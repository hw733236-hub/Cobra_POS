/**
 * Web Bluetooth transport for ESC/POS printers.
 *
 * Chinese BLE receipt printers do not share one GATT layout: common layouts
 * are 0xFF00/0xFF01-02, 0x18F0/0x2AF1, 0xFFE0/0xFFE1 and Microchip-style
 * transparent UART. Instead of hard-coding one UUID we request the device,
 * enumerate its primary services and pick the first writable characteristic.
 * A few known UUIDs are also added as optionalServices so Chrome grants
 * access to them after the user picks the printer.
 */
const COMMON_SERVICES = [
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-afd5a70a5f6b',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const KNOWN_CHARACTERISTICS = [
  '0000ff01-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '00002af1-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
];

const CHUNK_SIZE = 20;
const CHUNK_DELAY_MS = 10;

interface GattCharacteristicLike {
  uuid: string;
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

interface GattServiceLike {
  uuid: string;
  getCharacteristics(): Promise<GattCharacteristicLike[]>;
  getCharacteristic?(uuid: string): Promise<GattCharacteristicLike>;
}

interface GattServerLike {
  connected: boolean;
  connect(): Promise<GattServerLike>;
  disconnect(): void;
  getPrimaryServices(): Promise<GattServiceLike[]>;
  getPrimaryService(uuid: string): Promise<GattServiceLike>;
}

export interface BluetoothDeviceLike {
  id: string;
  name?: string | null;
  gatt?: GattServerLike | null;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface WebBluetoothApi {
  requestDevice(options: {
    acceptAllDevices?: boolean;
    filters?: Array<Record<string, unknown>>;
    optionalServices?: string[];
  }): Promise<BluetoothDeviceLike>;
  getDevices?(): Promise<BluetoothDeviceLike[]>;
}

function getApi(): WebBluetoothApi | null {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const api = (navigator as Navigator & { bluetooth?: WebBluetoothApi }).bluetooth;
  return api || null;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return false;
  }
  return getApi() !== null;
}

export class BluetoothPrinterTransport {
  private device: BluetoothDeviceLike | null = null;
  private characteristic: GattCharacteristicLike | null = null;
  private disconnectHandler: (() => void) | null = null;
  private serviceUuid = '';
  private characteristicUuid = '';
  onDisconnect: (() => void) | null = null;

  get isConnected(): boolean {
    return Boolean(this.device?.gatt?.connected && this.characteristic);
  }

  get connectionInfo(): { serviceUuid: string; characteristicUuid: string } {
    return {
      serviceUuid: this.serviceUuid,
      characteristicUuid: this.characteristicUuid,
    };
  }

  get deviceName(): string {
    return this.device?.name?.trim() || '';
  }

  async requestAndConnect(): Promise<{ id: string; name: string }> {
    const api = getApi();
    if (!api) {
      throw new Error('Web Bluetooth is not available in this browser.');
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw new Error('Bluetooth printing requires HTTPS or localhost.');
    }

    const device = await api.requestDevice({
      acceptAllDevices: true,
      optionalServices: COMMON_SERVICES,
    });
    // Only drop the current link after the user actually picked a device.
    this.disconnect();
    await this.connectDevice(device);    return {
      id: device.id,
      name: device.name?.trim() || 'Bluetooth printer',
    };
  }

  /** Reconnect a device the user already granted, without a chooser. */
  async connectSaved(deviceId: string): Promise<string | null> {
    const api = getApi();
    if (!api?.getDevices) {
      return null;
    }
    const devices = await api.getDevices();
    const device = devices.find((item) => item.id === deviceId);
    if (!device) {
      return null;
    }
    await this.connectDevice(device);
    return device.name?.trim() || 'Saved printer';
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this.characteristic) {
      throw new Error('Printer is not connected.');
    }
    const characteristic = this.characteristic;
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const chunk = bytes.slice(offset, offset + CHUNK_SIZE);
      if (characteristic.properties.write) {
        await characteristic.writeValue(chunk as unknown as BufferSource);
      } else if (characteristic.properties.writeWithoutResponse) {
        if (!characteristic.writeValueWithoutResponse) {
          throw new Error('Printer characteristic cannot write data.');
        }
        await characteristic.writeValueWithoutResponse(chunk as unknown as BufferSource);
      } else {
        throw new Error('Printer characteristic cannot write data.');
      }
      await delay(CHUNK_DELAY_MS);
    }
  }

  disconnect(): void {
    if (this.device && this.disconnectHandler) {
      this.device.removeEventListener?.('gattserverdisconnected', this.disconnectHandler);
    }
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.device = null;
    this.characteristic = null;
    this.disconnectHandler = null;
    this.serviceUuid = '';
    this.characteristicUuid = '';
  }

  private async connectDevice(device: BluetoothDeviceLike): Promise<void> {
    if (!device.gatt) {
      throw new Error('This device does not expose a Bluetooth GATT server.');
    }
    if (this.device) {
      this.disconnect();
    }

    this.device = device;
    this.disconnectHandler = () => {
      this.characteristic = null;
      this.onDisconnect?.();
    };
    device.addEventListener?.('gattserverdisconnected', this.disconnectHandler);

    const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
    // Some portable printers need a moment after the GATT link is ready.
    await delay(300);

    const services = await collectServices(server);
    for (const service of services) {
      const characteristic = await findWritableCharacteristic(service);
      if (characteristic) {
        this.characteristic = characteristic;
        this.serviceUuid = service.uuid;
        this.characteristicUuid = characteristic.uuid;
        return;
      }
    }

    this.disconnect();
    throw new Error(
      'No writable BLE characteristic found on this printer. ' +
        'It may use Bluetooth Classic (SPP), which Web Bluetooth cannot access. ' +
        'Use a BLE printer, or the browser-print fallback.',
    );
  }
}

async function collectServices(server: GattServerLike): Promise<GattServiceLike[]> {
  try {
    const services = await server.getPrimaryServices();
    if (services.length) {
      return services;
    }
  } catch {
    // Some builds restrict enumeration; fall back to known UUIDs below.
  }
  const found: GattServiceLike[] = [];
  for (const uuid of COMMON_SERVICES) {
    try {
      found.push(await server.getPrimaryService(uuid));
    } catch {
      // Service not present on this printer.
    }
  }
  return found;
}

async function findWritableCharacteristic(
  service: GattServiceLike,
): Promise<GattCharacteristicLike | null> {
  let characteristics: GattCharacteristicLike[] = [];
  try {
    characteristics = await service.getCharacteristics();
  } catch {
    // Fall through to known characteristic UUIDs.
  }

  const writable =
    characteristics.find((item) => item.properties.write) ||
    characteristics.find((item) => item.properties.writeWithoutResponse);
  if (writable) {
    return writable;
  }

  for (const uuid of KNOWN_CHARACTERISTICS) {
    try {
      const characteristic = await service.getCharacteristic?.(uuid);
      if (characteristic?.properties.write || characteristic?.properties.writeWithoutResponse) {
        return characteristic;
      }
    } catch {
      // Characteristic not available.
    }
  }
  return null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
