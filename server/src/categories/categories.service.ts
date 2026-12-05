import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Category } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** 全部分类，按 sort 升序 */
  findAll(): Promise<Category[]> {
    return this.prisma.category.findMany({
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
  }

  create(dto: CreateCategoryDto): Promise<Category> {
    return this.prisma.category.create({
      data: {
        name: dto.name,
        sort: dto.sort ?? 0,
        status: dto.status ?? true,
      },
    });
  }

  async update(id: number, dto: UpdateCategoryDto): Promise<Category> {
    await this.ensureExists(id);
    return this.prisma.category.update({
      where: { id },
      data: { name: dto.name, sort: dto.sort, status: dto.status },
    });
  }

  /** 删除分类；该分类下存在商品时拒绝 */
  async remove(id: number): Promise<{ deleted: true }> {
    await this.ensureExists(id);
    const count = await this.prisma.product.count({ where: { categoryId: id } });
    if (count > 0) {
      throw new ConflictException('This category still has products and cannot be deleted');
    }
    await this.prisma.category.delete({ where: { id } });
    return { deleted: true };
  }

  private async ensureExists(id: number): Promise<void> {
    const found = await this.prisma.category.findUnique({ where: { id } });
    if (!found) {
      throw new NotFoundException('Category not found');
    }
  }
}
