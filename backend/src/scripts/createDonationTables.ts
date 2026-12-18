import {
  CreateTableCommand,
  DescribeTableCommand,
  type CreateTableCommandInput,
} from "@aws-sdk/client-dynamodb";
import { dynamoDBClient } from "../config/dynamodb";

const TABLES: CreateTableCommandInput[] = [
  {
    TableName: process.env.LOCATIONS_TABLE || "Locations",
    AttributeDefinitions: [
      { AttributeName: "locationId", AttributeType: "S" },
      { AttributeName: "qrReference", AttributeType: "S" },
    ],
    KeySchema: [{ AttributeName: "locationId", KeyType: "HASH" }],
    GlobalSecondaryIndexes: [
      {
        IndexName: "QrReferenceIndex",
        KeySchema: [{ AttributeName: "qrReference", KeyType: "HASH" }],
        Projection: { ProjectionType: "ALL" },
      },
    ],
    BillingMode: "PAY_PER_REQUEST",
  },
  {
    TableName: process.env.DONATIONS_TABLE || "Donations",
    AttributeDefinitions: [
      { AttributeName: "donationId", AttributeType: "S" },
      { AttributeName: "locationId", AttributeType: "S" },
      { AttributeName: "statusSubmittedAt", AttributeType: "S" },
      { AttributeName: "collectionBatchId", AttributeType: "S" },
    ],
    KeySchema: [{ AttributeName: "donationId", KeyType: "HASH" }],
    GlobalSecondaryIndexes: [
      {
        IndexName: "LocationStatusIndex",
        KeySchema: [
          { AttributeName: "locationId", KeyType: "HASH" },
          { AttributeName: "statusSubmittedAt", KeyType: "RANGE" },
        ],
        Projection: { ProjectionType: "ALL" },
      },
      {
        IndexName: "BatchIndex",
        KeySchema: [
          { AttributeName: "collectionBatchId", KeyType: "HASH" },
          { AttributeName: "donationId", KeyType: "RANGE" },
        ],
        Projection: { ProjectionType: "ALL" },
      },
    ],
    BillingMode: "PAY_PER_REQUEST",
  },
];

async function waitUntilActive(tableName: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const result = await dynamoDBClient.send(
      new DescribeTableCommand({ TableName: tableName }),
    );

    if (result.Table?.TableStatus === "ACTIVE") return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error(`Timed out waiting for table ${tableName} to become ACTIVE`);
}

async function main(): Promise<void> {
  if (!process.env.DYNAMODB_ENDPOINT) {
    throw new Error(
      "DYNAMODB_ENDPOINT is missing. Refusing to create tables without an explicit local DynamoDB endpoint.",
    );
  }

  for (const table of TABLES) {
    const tableName = table.TableName!;

    try {
      await dynamoDBClient.send(new CreateTableCommand(table));
      console.log(`Created table ${tableName}.`);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "name" in error &&
        error.name === "ResourceInUseException"
      ) {
        console.log(`Table ${tableName} already exists; leaving it unchanged.`);
      } else {
        throw error;
      }
    }

    await waitUntilActive(tableName);
    console.log(`Table ${tableName} is ACTIVE.`);
  }

  console.log("Local Donations and Locations tables are ready.");
}

main().catch((error: unknown) => {
  console.error("Failed to create local Donations/Locations tables:", error);
  process.exitCode = 1;
});
