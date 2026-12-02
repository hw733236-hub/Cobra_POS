import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BalanceSheetDto } from './dto/balance-sheet.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { FinanceRangeDto } from './dto/finance-range.dto';
import { QueryExpensesDto } from './dto/query-expenses.dto';
import { FinanceService } from './finance.service';

/** 财务三表与费用管理：仅店长可访问 */
@Controller('finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.manager)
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
