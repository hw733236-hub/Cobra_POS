import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { InventoryAccessGuard } from '../common/guards/inventory-access.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { InventoryService } from './inventory.service';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryStockLogsDto } from './dto/query-stock-logs.dto';
import { StockCheckDto } from './dto/stock-check.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockOutDto } from './dto/stock-out.dto';

@Controller('inventory')
@UseGuards(JwtAuthGuard)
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
  @UseGuards(InventoryAccessGuard)
  stockIn(@CurrentUser() user: AuthUser, @Body() dto: StockInDto) {
    return this.inventoryService.stockIn(dto, user.id);
  }

  @Post('out')
  @UseGuards(InventoryAccessGuard)
  stockOut(@CurrentUser() user: AuthUser, @Body() dto: StockOutDto) {
    return this.inventoryService.stockOut(dto, user.id);
  }

  @Post('check')
  @UseGuards(InventoryAccessGuard)
  stockCheck(@CurrentUser() user: AuthUser, @Body() dto: StockCheckDto) {
    return this.inventoryService.stockCheck(dto, user.id);
  }
}
