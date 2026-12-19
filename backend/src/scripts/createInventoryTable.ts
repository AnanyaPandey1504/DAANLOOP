
import {
  CreateTableCommand,
  DescribeTableCommand,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";

import { dynamoDBClient, requireLocalDynamoDB } from "../config/dynamodb";

requireLocalDynamoDB();

const TABLE_NAME =
  process.env.INVENTORY_TABLE_NAME || "DaanLoopInventory";

async function createInventoryTable(): Promise<void> {
  try {
    // Check whether the table already exists.
    try {
      await dynamoDBClient.send(
        new DescribeTableCommand({
          TableName: TABLE_NAME,
        })
      );

      console.log(`Table "${TABLE_NAME}" already exists. No changes made.`);
      return;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.name !== "ResourceNotFoundException"
      ) {
        throw error;
      }
    }

    // Create the Inventory table and its GSI.
    await dynamoDBClient.send(
      new CreateTableCommand({
        TableName: TABLE_NAME,

        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
          { AttributeName: "GSI1PK", AttributeType: "S" },
          { AttributeName: "GSI1SK", AttributeType: "S" },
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

    console.log(`Inventory table "${TABLE_NAME}" is ready.`);
  } catch (error) {
    console.error("Inventory table creation failed:", error);
    process.exitCode = 1;
  }
}

void createInventoryTable();

