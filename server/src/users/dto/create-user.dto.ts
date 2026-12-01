import { IsString, Length } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @Length(1, 40, { message: '姓名长度需为 1~40 位' })
  name: string;
}
