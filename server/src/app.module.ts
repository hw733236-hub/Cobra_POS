import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { BackupModule } from './backup/backup.module';
import { CatalogModule } from './catalog/catalog.module';
import { CategoriesModule } from './categories/categories.module';
import { FinanceModule } from './finance/finance.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentAccountsModule } from './payment-accounts/payment-accounts.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { PurchasesModule } from './purchases/purchases.module';
import { ShiftsModule } from './shifts/shifts.module';
import { StoreModule } from './store/store.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ShiftsModule,
    CategoriesModule,
    ProductsModule,
    UploadsModule,
    CatalogModule,
    OrdersModule,
    InventoryModule,
    PaymentAccountsModule,
    StoreModule,
    SuppliersModule,
    PurchasesModule,
    FinanceModule,
    BackupModule,
  ],
})
export class AppModule {}
