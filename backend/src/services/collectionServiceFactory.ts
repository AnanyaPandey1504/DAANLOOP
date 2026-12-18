
import { DynamoDBCollectionRepository } from "../repositories/dynamodbCollectionRepository";
import { DynamoDonationReader } from "../repositories/dynamoDonationReader";
import { CollectionService } from "./collectionService";

export function createCollectionService(): CollectionService {
  const collectionRepository = new DynamoDBCollectionRepository();
  const donationReader = new DynamoDonationReader();

  return new CollectionService(
    collectionRepository,
    donationReader
  );
}
