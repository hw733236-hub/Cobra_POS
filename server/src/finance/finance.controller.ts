import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RequirePermission } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModuleAccessGuard } from '../common/guards/module-access.guard';
import { BalanceSheetDto } from './dto/balance-sheet.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { FinanceRangeDto } from './dto/finance-range.dto';
import { QueryExpensesDto } from './dto/query-expenses.dto';
import { FinanceService } from './finance.service';

/** 财务三表与费用管理：店长或获得 Finance permission 的员工可访问 */
@Controller('finance')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
@RequirePermission('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Get('income-statement')
  incomeStatement(@Query() query: FinanceRangeDto) {
    return this.financeService.incomeStatement(query);
  }

  @Get('balance-sheet')
  balanceSheet(@Query() query: BalanceSheetDto) {
    return this.financeService.balanceSheet(query);
  }

  @Get('cash-flow')
  cashFlow(@Query() query: FinanceRangeDto) {
    return this.financeService.cashFlow(query);
  }

  @Get('expenses')
  listExpenses(@Query() query: QueryExpensesDto) {
    return this.financeService.listExpenses(query);
  }

  @Post('expenses')
  createExpense(@Body() dto: CreateExpenseDto) {
    return this.financeService.createExpense(dto);
  }
}
