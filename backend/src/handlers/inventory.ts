import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../shared/auth';
import { successResponse, errorResponse } from '../shared/response';
import { DynamoDBInventoryRepository } from '../repositories/dynamodbInventoryRepository';
import { DonationRepository } from '../modules/donations/donation.repository';
import { inventoryView } from '../modules/inventory/inventory-view';

async function inventory(event: APIGatewayProxyEvent, kind: 'all' | 'locations') {
  try {
    requireRole(event, ['ADMIN', 'VOLUNTEER']);
    const [records, locations] = await Promise.all([new DynamoDBInventoryRepository().getInventory(), new DonationRepository().listLocations()]);
    const view = inventoryView(records, locations.map((row) => row.locationId));
    return successResponse(kind === 'all' ? view.inventory : locations.map(({ locationId, locationName }) => ({ locationId, locationName, inventory: view.inventoryByLocation.filter((row) => row.locationId === locationId) })));
  } catch (error) { return errorResponse(error); }
}
export const list = (event: APIGatewayProxyEvent) => inventory(event, 'all');
export const summary = list;
export const locations = (event: APIGatewayProxyEvent) => inventory(event, 'locations');
