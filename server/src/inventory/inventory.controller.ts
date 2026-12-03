import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModuleAccessGuard } from '../common/guards/module-access.guard';
import { InventoryService } from './inventory.service';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryStockLogsDto } from './dto/query-stock-logs.dto';
import { StockCheckDto } from './dto/stock-check.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockOutDto } from './dto/stock-out.dto';

@Controller('inventory')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
@RequirePermission('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  findAll(@Query() query: QueryInventoryDto) {
    return this.inventoryService.findAll(query);
  }

  @Get('logs')
  findLogs(@Query() query: QueryStockLogsDto) {
    return this.inventoryService.findLogs(query);
  }

  @Post('in')
  stockIn(@CurrentUser() user: AuthUser, @Body() dto: StockInDto) {
    return this.inventoryService.stockIn(dto, user.id);
  }

  @Post('out')
  stockOut(@CurrentUser() user: AuthUser, @Body() dto: StockOutDto) {
    return this.inventoryService.stockOut(dto, user.id);
  }

  @Post('check')
  stockCheck(@CurrentUser() user: AuthUser, @Body() dto: StockCheckDto) {
    return this.inventoryService.stockCheck(dto, user.id);
  }
}
