
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { getEnv } from './env';

let docClient: DynamoDBDocumentClient | null = null;

/**
 * Returns a singleton DynamoDBDocumentClient configured for the current AWS region.
 * Supports DynamoDB Local through DYNAMODB_ENDPOINT.
 */
export function getDynamoDbClient(): DynamoDBDocumentClient {
  if (!docClient) {
    const { AWS_REGION } = getEnv();
    const endpoint = process.env.DYNAMODB_ENDPOINT;

    const client = new DynamoDBClient({
      region: AWS_REGION,
      ...(endpoint
        ? {
            endpoint,
            credentials: {
              accessKeyId: 'local',
              secretAccessKey: 'local',
            },
          }
        : {}),
    });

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
