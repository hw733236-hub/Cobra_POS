import { Injectable, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateStoreDto } from './dto/update-store.dto';

@Injectable()
export class StoreService {
  constructor(private readonly prisma: PrismaService) {}

  /** 单门店配置（PRD 4.11：单门店，信息来自后端 GET /store） */
  async findOne() {
    return this.toView(await this.getStore());
  }

  /** 更新门店信息（仅店长） */
  async update(dto: UpdateStoreDto) {
    const store = await this.getStore();
    const updated = await this.prisma.store.update({
      where: { id: store.id },
      data: {
        name: dto.name?.trim(),
        address: this.blankToNull(dto.address),
        phone: this.blankToNull(dto.phone),
        businessHours: this.blankToNull(dto.businessHours),
        code: this.blankToNull(dto.code),
        refundWindowHours: dto.refundWindowHours,
      },
    });
    return this.toView(updated);
  }

  private async getStore(): Promise<Store> {
    const store = await this.prisma.store.findFirst({ orderBy: { id: 'asc' } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    return store;
  }

  /** undefined 保持原值；空字符串落库为 null */
  private blankToNull(value?: string): string | null | undefined {
    if (value === undefined) {
      return undefined;
    }
    return value.trim() || null;
  }

  private toView(store: Store) {
    return {
      id: store.id,
      name: store.name,
      address: store.address,
      phone: store.phone,
      businessHours: store.businessHours,
      code: store.code,
      status: store.status,
      refundWindowHours: store.refundWindowHours,
    };
  }
}
