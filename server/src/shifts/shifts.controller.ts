import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ShiftsService } from './shifts.service';

@Controller('shifts')
@UseGuards(JwtAuthGuard)
export class ShiftsController {
  constructor(private readonly shiftsService: ShiftsService) {}

  @Post('start')
  start(@CurrentUser() user: AuthUser) {
    return this.shiftsService.start(user.id);
  }

  @Get('current')
  current(@CurrentUser() user: AuthUser) {
    return this.shiftsService.current(user.id);
  }

  @Patch(':id/end')
  end(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.shiftsService.end(user.id, id);
  }
}
