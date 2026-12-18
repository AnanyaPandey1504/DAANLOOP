import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from './dynamodb';

export async function scanRows<T>(table: string): Promise<T[]> {
  const rows: T[] = [];
  let cursor: Record<string, unknown> | undefined;
  do {
    const page = await getDynamoDbClient().send(new ScanCommand({ TableName: table, ExclusiveStartKey: cursor }));
    rows.push(...((page.Items ?? []) as T[]));
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return rows;
}
