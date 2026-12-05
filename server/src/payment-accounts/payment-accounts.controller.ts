import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { PayChannel, Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UpdatePaymentAccountDto } from './dto/update-payment-account.dto';
import { PaymentAccountsService } from './payment-accounts.service';

@Controller('payment-accounts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaymentAccountsController {
  constructor(
    private readonly paymentAccountsService: PaymentAccountsService,
  ) {}

  @Get()
  findAll() {
    return this.paymentAccountsService.findAll();
  }

  @Patch(':channel')
  @Roles(Role.super_admin)
  update(
    @Param('channel') channel: PayChannel,
    @Body() dto: UpdatePaymentAccountDto,
  ) {
    return this.paymentAccountsService.update(channel, dto);
  }
}

