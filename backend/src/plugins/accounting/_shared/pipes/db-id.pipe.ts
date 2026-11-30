import {
  BadRequestException,
  Injectable,
  type ArgumentMetadata,
  type PipeTransform,
} from '@nestjs/common';

/** The largest value an `int` column holds: anything above it makes the database raise, not answer. */
export const MAX_DB_ID = 2147483647;

/**
 * A path id that can name a row: digits only, from 1 to the `int` maximum. `ParseIntPipe` alone
 * lets `99999999999` through to a query on an `int` column, which Postgres refuses with an
 * out-of-range error that would surface as a server error instead of a 400.
 */
@Injectable()
export class DbIdPipe implements PipeTransform<string, number> {
  transform(value: string, metadata: ArgumentMetadata): number {
    const id = /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isInteger(id) || id < 1 || id > MAX_DB_ID) {
      throw new BadRequestException(
        `${metadata.data ?? 'id'} must be a whole number from 1 to ${MAX_DB_ID}.`,
      );
    }
    return id;
  }
}
