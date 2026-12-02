/**
 * Minimal ESC/POS byte builder for 58mm / 80mm thermal receipt printers.
 *
 * Only the subset used by Cobra POS is implemented: initialise, alignment,
 * bold, character size, feed and cut. Everything printers do not implement
 * (e.g. an unknown cut command) is ignored by the device.
 */
const ESC = 0x1b;
const GS = 0x1d;

export type EscPosAlign = 'left' | 'center' | 'right';

const ALIGN_CODE: Record<EscPosAlign, number> = {
  left: 0,
  center: 1,
  right: 2,
};

export class EscPosBuilder {
  private readonly encoder = new TextEncoder();
  private readonly parts: Uint8Array[] = [];

  private push(bytes: number[]): this {
    this.parts.push(new Uint8Array(bytes));
    return this;
  }

  /** ESC @ — reset printer state. */
  init(): this {
    return this.push([ESC, 0x40]);
  }

  align(value: EscPosAlign): this {
    return this.push([ESC, 0x61, ALIGN_CODE[value]]);
  }

  /** ESC E n — emphasised (bold) mode. */
  bold(on: boolean): this {
    return this.push([ESC, 0x45, on ? 1 : 0]);
  }

  /** GS ! n — width/height multipliers, 1 = normal. */
  size(width = 1, height = 1): this {
    const w = Math.min(8, Math.max(1, width));
    const h = Math.min(8, Math.max(1, height));
    return this.push([GS, 0x21, ((w - 1) << 4) | (h - 1)]);
  }

  text(value: string): this {
    this.parts.push(this.encoder.encode(value));
    return this;
  }

  line(value = ''): this {
    return this.text(`${value}\n`);
  }

  /** ESC d n — feed n lines. */
  feed(lines = 1): this {
    return this.push([ESC, 0x64, Math.max(1, Math.min(255, lines))]);
  }

  /** GS V — paper cut (partial by default). Printers without a cutter ignore it. */
  cut(partial = true): this {
    return this.push([GS, 0x56, partial ? 66 : 65, 0]);
  }

  build(): Uint8Array {
    const total = this.parts.reduce((sum, part) => sum + part.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of this.parts) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out;
  }
}
