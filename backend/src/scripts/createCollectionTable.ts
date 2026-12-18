
import {
  CreateTableCommand,
  DescribeTableCommand,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";

import { dynamoDBClient } from "../config/dynamodb";

const TABLE_NAME =
  process.env.COLLECTION_TABLE_NAME || "DaanLoopCollections";

async function createCollectionTable(): Promise<void> {
  try {
    // Check whether the table already exists.
    try {
      await dynamoDBClient.send(
        new DescribeTableCommand({
          TableName: TABLE_NAME,
        })
      );

      console.log(
        `Table "${TABLE_NAME}" already exists. No changes made.`
      );
      return;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.name !== "ResourceNotFoundException"
      ) {
        throw error;
      }
    }

    // Create collection table with two GSIs.
    await dynamoDBClient.send(
      new CreateTableCommand({
        TableName: TABLE_NAME,

        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
          { AttributeName: "GSI1PK", AttributeType: "S" },
          { AttributeName: "GSI1SK", AttributeType: "S" },
          { AttributeName: "GSI2PK", AttributeType: "S" },
          { AttributeName: "GSI2SK", AttributeType: "S" },
        ],

        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" },
        ],

        GlobalSecondaryIndexes: [
          {
            IndexName: "GSI1",
            KeySchema: [
              { AttributeName: "GSI1PK", KeyType: "HASH" },
              { AttributeName: "GSI1SK", KeyType: "RANGE" },
            ],
            Projection: {
              ProjectionType: "ALL",
            },
          },
          {
            IndexName: "GSI2",
            KeySchema: [
              { AttributeName: "GSI2PK", KeyType: "HASH" },
              { AttributeName: "GSI2SK", KeyType: "RANGE" },
            ],
            Projection: {
              ProjectionType: "ALL",
            },
          },
        ],

        BillingMode: "PAY_PER_REQUEST",
      })
    );

    console.log(`Creating table "${TABLE_NAME}"...`);

    await waitUntilTableExists(
      {
        client: dynamoDBClient,
        maxWaitTime: 60,
      },
      {
        TableName: TABLE_NAME,
      }
    );

    console.log(
      `Collection table "${TABLE_NAME}" is ready.`
    );
  } catch (error) {
    console.error("Collection table creation failed:", error);
    process.exitCode = 1;
  }
}

void createCollectionTable();
