import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { RolesGuard } from './roles.guard';
import { AuthController } from '../../modules/auth/auth.controller';
import { CategoriesController } from '../../modules/categories/categories.controller';
import { DashboardController } from '../../modules/dashboard/dashboard.controller';
import { HealthController } from '../../modules/health/health.controller';
import { ProductsController } from '../../modules/products/products.controller';
import { ReportsController } from '../../modules/reports/reports.controller';
import { StockController } from '../../modules/stock/stock.controller';
import { TransactionsController } from '../../modules/transactions/transactions.controller';
import { UsersController } from '../../modules/users/users.controller';

function createContext(
  handler: object,
  controllerClass: object,
  user?: { role?: Role | string },
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard & Endpoint Access Policy', () => {
  describe('RolesGuard unit behavior', () => {
    it('allows @Public() handler even when class has @Roles(OWNER)', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class MixedController {
        open() {}
      }
      Reflect.defineMetadata(ROLES_KEY, [Role.OWNER], MixedController);
      Reflect.defineMetadata(IS_PUBLIC_KEY, true, MixedController.prototype.open);

      const ctx = createContext(
        MixedController.prototype.open,
        MixedController,
        undefined,
      );
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('allows authenticated request when no @Roles metadata is attached', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class OpenAuthController {
        read() {}
      }

      const ctx = createContext(
        OpenAuthController.prototype.read,
        OpenAuthController,
        { role: Role.KASIR },
      );
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('allows OWNER on @Roles(OWNER) endpoint', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class OwnerController {
        manage() {}
      }
      Reflect.defineMetadata(ROLES_KEY, [Role.OWNER], OwnerController.prototype.manage);

      const ctx = createContext(
        OwnerController.prototype.manage,
        OwnerController,
        { role: Role.OWNER },
      );
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('rejects KASIR on @Roles(OWNER) endpoint with 403 FORBIDDEN', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class OwnerController {
        manage() {}
      }
      Reflect.defineMetadata(ROLES_KEY, [Role.OWNER], OwnerController.prototype.manage);

      const ctx = createContext(
        OwnerController.prototype.manage,
        OwnerController,
        { role: Role.KASIR },
      );

      expect(() => guard.canActivate(ctx)).toThrow(AppException);
      try {
        guard.canActivate(ctx);
      } catch (err) {
        expect(err).toMatchObject({
          code: ErrorCode.FORBIDDEN,
          status: HttpStatus.FORBIDDEN,
        });
      }
    });

    it('allows both OWNER and KASIR on @Roles(OWNER, KASIR) endpoint', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class SharedController {
        list() {}
      }
      Reflect.defineMetadata(
        ROLES_KEY,
        [Role.OWNER, Role.KASIR],
        SharedController.prototype.list,
      );

      expect(
        guard.canActivate(
          createContext(SharedController.prototype.list, SharedController, {
            role: Role.OWNER,
          }),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          createContext(SharedController.prototype.list, SharedController, {
            role: Role.KASIR,
          }),
        ),
      ).toBe(true);
    });

    it('rejects missing user or unrecognized role on @Roles endpoint with 403 FORBIDDEN', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      class SharedController {
        list() {}
      }
      Reflect.defineMetadata(
        ROLES_KEY,
        [Role.OWNER, Role.KASIR],
        SharedController.prototype.list,
      );

      for (const user of [undefined, {}, { role: 'UNKNOWN' }]) {
        const ctx = createContext(
          SharedController.prototype.list,
          SharedController,
          user,
        );
        try {
          guard.canActivate(ctx);
          fail('Expected AppException 403 FORBIDDEN');
        } catch (err) {
          expect(err).toMatchObject({
            code: ErrorCode.FORBIDDEN,
            status: HttpStatus.FORBIDDEN,
          });
        }
      }
    });
  });

  describe('Controller route metadata matrix (SRS Section 4 & 6)', () => {
    const reflector = new Reflector();

    const expectedPolicy: Record<
      string,
      'PUBLIC' | 'OWNER_ONLY' | 'OWNER_AND_KASIR'
    > = {
      'HealthController.check': 'PUBLIC',
      'AuthController.login': 'PUBLIC',
      'AuthController.me': 'OWNER_AND_KASIR',
      'UsersController.findAll': 'OWNER_ONLY',
      'UsersController.create': 'OWNER_ONLY',
      'UsersController.update': 'OWNER_ONLY',
      'CategoriesController.findAll': 'OWNER_AND_KASIR',
      'CategoriesController.create': 'OWNER_ONLY',
      'CategoriesController.update': 'OWNER_ONLY',
      'CategoriesController.remove': 'OWNER_ONLY',
      'ProductsController.findAll': 'OWNER_AND_KASIR',
      'ProductsController.findLowStock': 'OWNER_AND_KASIR',
      'ProductsController.findOne': 'OWNER_AND_KASIR',
      'ProductsController.create': 'OWNER_ONLY',
      'ProductsController.update': 'OWNER_ONLY',
      'StockController.stockIn': 'OWNER_AND_KASIR',
      'StockController.findMovements': 'OWNER_AND_KASIR',
      'StockController.adjust': 'OWNER_ONLY',
      'TransactionsController.create': 'OWNER_AND_KASIR',
      'TransactionsController.findAll': 'OWNER_AND_KASIR',
      'TransactionsController.findOne': 'OWNER_AND_KASIR',
      'TransactionsController.cancel': 'OWNER_ONLY',
      'DashboardController.getSummary': 'OWNER_AND_KASIR',
      'ReportsController.getSales': 'OWNER_ONLY',
      'ReportsController.getTopProducts': 'OWNER_ONLY',
      'ReportsController.getStock': 'OWNER_ONLY',
    };

    const allControllers = [
      HealthController,
      AuthController,
      UsersController,
      CategoriesController,
      ProductsController,
      StockController,
      TransactionsController,
      DashboardController,
      ReportsController,
    ];

    it('declares explicit @Public() or @Roles() metadata on every controller endpoint matching SRS', () => {
      const discovered: string[] = [];

      for (const ControllerClass of allControllers) {
        const prototype = ControllerClass.prototype as unknown as Record<
          string,
          unknown
        >;
        const methodNames = Object.getOwnPropertyNames(prototype).filter(
          (name) => name !== 'constructor',
        );

        for (const methodName of methodNames) {
          const handler = prototype[methodName];
          if (typeof handler !== 'function') continue;

          const hasHttpMethod =
            Reflect.getMetadata(METHOD_METADATA, handler) !== undefined &&
            Reflect.getMetadata(PATH_METADATA, handler) !== undefined;
          if (!hasHttpMethod) continue;

          const key = `${ControllerClass.name}.${methodName}`;
          discovered.push(key);

          const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            handler,
            ControllerClass,
          ]);
          const roles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
            handler,
            ControllerClass,
          ]);

          const expected = expectedPolicy[key];
          expect(expected).toBeDefined();

          if (expected === 'PUBLIC') {
            expect(isPublic).toBe(true);
          } else if (expected === 'OWNER_ONLY') {
            expect(isPublic).not.toBe(true);
            expect(roles).toEqual([Role.OWNER]);
          } else {
            expect(isPublic).not.toBe(true);
            expect(roles).toEqual(
              expect.arrayContaining([Role.OWNER, Role.KASIR]),
            );
            expect(roles).toHaveLength(2);
          }
        }
      }

      expect(discovered.sort()).toEqual(Object.keys(expectedPolicy).sort());
    });
  });
});
