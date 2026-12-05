import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { contentDisposition } from '../common/csv-filename';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModuleAccessGuard } from '../common/guards/module-access.guard';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { ExportPurchasesDto } from './dto/export-purchases.dto';
import { QueryPurchasesDto } from './dto/query-purchases.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';
import { PurchasesService } from './purchases.service';

@Controller('purchases')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
@RequirePermission('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  findAll(@Query() query: QueryPurchasesDto) {
    return this.purchasesService.findAll(query);
  }

  /** 导出采购单 CSV（须在 :id 之前声明，避免被当作 id 解析） */
  @Get('export')
  async export(
    @Query() query: ExportPurchasesDto,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, csv } = await this.purchasesService.exportCsv(
      query.from,
      query.to,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', contentDisposition(filename));
    res.send(csv);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.purchasesService.findOne(id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePurchaseDto) {
    return this.purchasesService.create(dto, user.id);
  }

  @Post(':id/receive')
  receive(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReceivePurchaseDto,
  ) {
    return this.purchasesService.receive(id, dto, user.id);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number) {
    return this.purchasesService.cancel(id);
  }
}
