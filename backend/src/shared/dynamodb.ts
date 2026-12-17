import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { getEnv } from './env';

let docClient: DynamoDBDocumentClient | null = null;

/**
 * Returns a singleton DynamoDBDocumentClient configured for the current AWS region.
 */
export function getDynamoDbClient(): DynamoDBDocumentClient {
  if (!docClient) {
    const { AWS_REGION } = getEnv();
    const client = new DynamoDBClient({ region: AWS_REGION });
    docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: {
        removeUndefinedValues: true,
        convertEmptyValues: false,
      },
      unmarshallOptions: {
        wrapNumbers: false,
      },
    });
  }
  return docClient;
}
