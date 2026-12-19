
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const region = process.env.AWS_REGION || "ap-south-1";

const endpoint = process.env.DYNAMODB_ENDPOINT;

const clientConfig = {
  region,
  ...(endpoint
    ? {
        endpoint,
        credentials: {
          accessKeyId: "local",
          secretAccessKey: "local",
        },
      }
    : {}),
};

const dynamoDBClient = new DynamoDBClient(clientConfig);

export const dynamoDBDocumentClient =
  DynamoDBDocumentClient.from(dynamoDBClient, {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  });

export { dynamoDBClient };


/** Require a local emulator before running schema setup or destructive test scripts. */
export function requireLocalDynamoDB(): void {
  if (!endpoint || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(endpoint).hostname)) {
    throw new Error('Set DYNAMODB_ENDPOINT to a localhost DynamoDB Local instance.');
  }
}
