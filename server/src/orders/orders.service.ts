import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ShiftStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { QueryOrdersDto, OrderRange } from './dto/query-orders.dto';

const USER_SELECT = { select: { id: true, name: true } } as const;
const ORDER_INCLUDE = {
  items: true,
  user: USER_SELECT,
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建订单：金额一律由服务端按商品当前价重算，明细写入快照；
   * `clientOrderNo` 唯一，重复提交幂等返回既有订单；订单归属当前进行中的班次。
   */
  async create(userId: number, dto: CreateOrderDto) {
    const account = await this.prisma.paymentAccount.findUnique({
      where: { channel: dto.payChannel },
    });
    if (!account || !account.enabled) {
      throw new BadRequestException('该收款方式不可用');
    }

    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
    });
    const byId = new Map(products.map((product) => [product.id, product]));

    const items = dto.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product || !product.onSale) {
        throw new BadRequestException('商品不存在或已下架');
      }
      return {
        productId: product.id,
        name: product.name,
        priceFen: product.priceFen,
        qty: item.qty,
        amountFen: product.priceFen * item.qty,
      };
    });

    const subtotalFen = items.reduce((sum, item) => sum + item.amountFen, 0);
    const discountFen = dto.discountFen ?? 0;
    if (discountFen > subtotalFen) {
      throw new BadRequestException('折扣金额不能超过应收金额');
    }

    const shift = await this.prisma.shift.findFirst({
      where: { userId, status: ShiftStatus.open },
    });

    try {
      return await this.prisma.order.create({
        data: {
          orderNo: buildOrderNo(),
          userId,
          shiftId: shift?.id ?? null,
          subtotalFen,
          discountFen,
          payableFen: subtotalFen - discountFen,
          payChannel: dto.payChannel,
          proofUrl: dto.proofUrl?.trim() || null,
          clientOrderNo: dto.clientOrderNo,
          items: { create: items },
        },
        include: ORDER_INCLUDE,
      });
    } catch (error) {
      return this.resolveDuplicate(error, dto.clientOrderNo);
    }
  }

  /** 分页查询：时间段 + 收款渠道过滤 */
  async findAll(query: QueryOrdersDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.OrderWhereInput = {};
    if (query.payChannel) {
      where.payChannel = query.payChannel;
    }
    const createdAt = resolveRange(query.range);
    if (createdAt) {
      where.createdAt = createdAt;
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize };
  }

  async findOne(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }
    return order;
  }

  /** clientOrderNo 唯一约束冲突时返回既有订单，实现幂等 */
  private async resolveDuplicate(error: unknown, clientOrderNo: string) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const existing = await this.prisma.order.findUnique({
        where: { clientOrderNo },
        include: ORDER_INCLUDE,
      });
      if (existing) {
        return existing;
      }
    }
    throw error;
  }
}

/** 生成唯一订单号：SO + 时间戳(yyyyMMddHHmmss) + 4 位随机数 */
function buildOrderNo(): string {
  const now = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const random = Math.floor(Math.random() * 9000 + 1000);
  return `SO${stamp}${random}`;
}

/** today：今日 00:00 起；week：近 7 天（含今日）00:00 起；all：不限 */
function resolveRange(
  range?: OrderRange,
): Prisma.DateTimeFilter | undefined {
  if (!range || range === 'all') {
    return undefined;
  }
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'week') {
    start.setDate(start.getDate() - 6);
  }
  return { gte: start };
}
