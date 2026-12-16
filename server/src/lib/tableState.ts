import { prisma } from './prisma.js';
import { emitRestaurantEvent } from '../realtime/socket.js';

/**
 * Recomputes independent table state dimensions (prepStatus, serviceStatus, paymentStatus)
 * from active session orders, service requests, and bills without overriding occupancyStatus.
 */
export async function syncTableDerivedStates(tableId: string) {
  const table = await prisma.restaurantTable.findUnique({
    where: { id: tableId },
    include: {
      sessions: {
        where: { status: 'ACTIVE' },
        orderBy: { startedAt: 'desc' },
        take: 1,
        include: {
          orders: { where: { status: { not: 'CANCELLED' } } },
          serviceRequests: { where: { status: { not: 'COMPLETED' } } },
          bills: true,
        },
      },
    },
  });

  if (!table) return null;

  const activeSession = table.sessions[0];
  if (!activeSession) {
    const updated = await prisma.restaurantTable.update({
      where: { id: tableId },
      data: {
        prepStatus: 'NONE',
        serviceStatus: 'NONE',
        paymentStatus: 'NONE',
      },
    });
    emitRestaurantEvent(table.restaurantId, 'floor:table-updated', updated);
    return updated;
  }

  // Prep status priority: PREPARING > NEW/ACCEPTED > READY > SERVED/COMPLETED > NONE
  const statuses = activeSession.orders.map((o) => o.status);
  let prepStatus = 'NONE';
  if (statuses.includes('PREPARING')) prepStatus = 'PREPARING';
  else if (statuses.includes('NEW') || statuses.includes('ACCEPTED')) prepStatus = 'NEW';
  else if (statuses.includes('READY')) prepStatus = 'READY';
  else if (statuses.includes('SERVED') || statuses.includes('COMPLETED')) prepStatus = 'SERVED';

  // Service request status
  let serviceStatus = 'NONE';
  if (activeSession.serviceRequests.some((r) => r.status === 'PENDING' || r.status === 'ASSIGNED')) {
    serviceStatus = 'PENDING';
  } else if (activeSession.serviceRequests.some((r) => r.status === 'ACCEPTED' || r.status === 'IN_PROGRESS')) {
    serviceStatus = 'IN_PROGRESS';
  }

  // Payment status
  const bill = activeSession.bills[0];
  let paymentStatus = 'NONE';
  if (bill) {
    paymentStatus = bill.status === 'PAID' ? 'PAID' : 'BILL_PENDING';
  } else if (activeSession.orders.length > 0) {
    paymentStatus = 'UNBILLED';
  }

  const updated = await prisma.restaurantTable.update({
    where: { id: tableId },
    data: {
      occupancyStatus: table.occupancyStatus === 'RESERVED' ? 'OCCUPIED' : table.occupancyStatus,
      prepStatus,
      serviceStatus,
      paymentStatus,
    },
  });

  emitRestaurantEvent(table.restaurantId, 'floor:table-updated', updated);
  return updated;
}
