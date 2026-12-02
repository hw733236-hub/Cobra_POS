import { defineStore } from 'pinia';

import { getStore } from '@/api/store';
import type { OrderDto } from '@/api/orders';
import {
  BluetoothPrinterTransport,
  isWebBluetoothSupported,
} from '@/printer/bluetooth';
import {
  buildReceiptBytes,
  buildTestReceiptBytes,
  paperChars,
  printReceiptInBrowser,
  type PaperWidth,
  type ReceiptContext,
} from '@/printer/receipt';

const PRINTER_ID_KEY = 'cobra_printer_id';
const PRINTER_NAME_KEY = 'cobra_printer_name';
const PAPER_KEY = 'cobra_printer_paper';
const AUTO_PRINT_KEY = 'cobra_print_receipt';

const transport = new BluetoothPrinterTransport();
let printChain: Promise<void> = Promise.resolve();

function enqueuePrint(task: () => Promise<void>): Promise<void> {
  const run = printChain.then(task, task);
  printChain = run.catch(() => undefined);
  return run;
}

interface PrinterState {
  initialized: boolean;
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  deviceId: string;
  deviceName: string;
  serviceUuid: string;
  characteristicUuid: string;
  lastError: string;
  autoPrintEnabled: boolean;
  paper: PaperWidth;
}

function readPaper(): PaperWidth {
  return localStorage.getItem(PAPER_KEY) === '80' ? '80' : '58';
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/cancel/i.test(message)) {
    return 'Pairing cancelled.';
  }
  return message || 'Printer operation failed.';
}

export const usePrinterStore = defineStore('printer', {
  state: (): PrinterState => ({
    initialized: false,
    supported: false,
    connected: false,
    connecting: false,
    deviceId: localStorage.getItem(PRINTER_ID_KEY) || '',
    deviceName: localStorage.getItem(PRINTER_NAME_KEY) || '',
    serviceUuid: '',
    characteristicUuid: '',
    lastError: '',
    autoPrintEnabled: localStorage.getItem(AUTO_PRINT_KEY) !== '0',
    paper: readPaper(),
  }),
  getters: {
    hasSavedPrinter: (state): boolean => Boolean(state.deviceId),
    /** Auto-print only when the cashier enabled it and paired a printer once. */
    autoPrintReady: (state): boolean =>
      state.autoPrintEnabled && Boolean(state.deviceId),
    charsPerLine: (state): number => paperChars(state.paper),
  },
  actions: {
    init(): void {
      if (this.initialized) {
        return;
      }
      this.initialized = true;
      this.supported = isWebBluetoothSupported();
      transport.onDisconnect = () => {
        this.connected = false;
        this.serviceUuid = '';
        this.characteristicUuid = '';
        this.lastError = 'Printer disconnected.';
      };
      if (this.supported && this.deviceId) {
        void this.reconnect(true);
      }
    },

    async pair(): Promise<void> {
      this.init();
      if (!this.supported) {
        throw new Error(
          'Web Bluetooth is not available. Use Android Chrome/Edge over HTTPS or localhost.',
        );
      }
      this.connecting = true;
      try {
        const device = await transport.requestAndConnect();
        this.deviceId = device.id;
        this.deviceName = device.name;
        localStorage.setItem(PRINTER_ID_KEY, device.id);
        localStorage.setItem(PRINTER_NAME_KEY, device.name);
        const info = transport.connectionInfo;
        this.serviceUuid = info.serviceUuid;
        this.characteristicUuid = info.characteristicUuid;
        this.connected = true;
        this.lastError = '';
      } catch (error) {
        this.connected = transport.isConnected;
        this.lastError = describeError(error);
        throw error;
      } finally {
        this.connecting = false;
      }
    },

    async reconnect(silent = false): Promise<boolean> {
      this.init();
      if (!this.deviceId) {
        return false;
      }
      this.connecting = true;
      try {
        const name = await transport.connectSaved(this.deviceId);
        if (!name) {
          throw new Error('Saved printer was not found. Pair it again.');
        }
        this.deviceName = name;
        localStorage.setItem(PRINTER_NAME_KEY, name);
        const info = transport.connectionInfo;
        this.serviceUuid = info.serviceUuid;
        this.characteristicUuid = info.characteristicUuid;
        this.connected = true;
        this.lastError = '';
        return true;
      } catch (error) {
        this.connected = false;
        if (!silent) {
          this.lastError = describeError(error);
        }
        return false;
      } finally {
        this.connecting = false;
      }
    },

    disconnect(): void {
      transport.disconnect();
      this.connected = false;
      this.serviceUuid = '';
      this.characteristicUuid = '';
      this.lastError = '';
    },

    forget(): void {
      transport.disconnect();
      this.deviceId = '';
      this.deviceName = '';
      this.connected = false;
      this.serviceUuid = '';
      this.characteristicUuid = '';
      this.lastError = '';
      localStorage.removeItem(PRINTER_ID_KEY);
      localStorage.removeItem(PRINTER_NAME_KEY);
    },

    setAutoPrint(value: boolean): void {
      this.autoPrintEnabled = value;
      localStorage.setItem(AUTO_PRINT_KEY, value ? '1' : '0');
    },

    setPaper(value: PaperWidth): void {
      this.paper = value;
      localStorage.setItem(PAPER_KEY, value);
    },

    async printTest(): Promise<void> {
      await enqueuePrint(async () => {
        const store = await getStore().catch(() => null);
        const bytes = buildTestReceiptBytes(store, this.paper);
        await this.sendBytes(bytes);
      });
    },

    async printOrder(order: OrderDto, changeFen?: number): Promise<void> {
      await enqueuePrint(async () => {
        const store = await getStore().catch(() => null);
        const context: ReceiptContext = {
          store,
          order,
          paper: this.paper,
          cashierName: order.user?.name,
          changeFen,
        };
        const bytes = buildReceiptBytes(context);
        await this.sendBytes(bytes);
      });
    },

    /** System print / PDF fallback; opens the window before any await. */
    browserPrintOrder(order: OrderDto): void {
      printReceiptInBrowser({
        store: null,
        order,
        paper: this.paper,
        cashierName: order.user?.name,
      });
    },

    async sendBytes(bytes: Uint8Array): Promise<void> {
      await this.ensureConnected();
      try {
        await transport.write(bytes);
        this.connected = true;
        this.lastError = '';
      } catch (error) {
        this.connected = false;
        this.lastError = describeError(error);
        throw error;
      }
    },

    async ensureConnected(): Promise<void> {
      if (transport.isConnected) {
        return;
      }
      const restored = await this.reconnect(true);
      if (restored) {
        return;
      }
      throw new Error('Printer is not connected. Open Settings > Printer and pair it first.');
    },
  },
});
