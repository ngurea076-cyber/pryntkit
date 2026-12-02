import type { TicketRecord } from "./tickets.service.js";

/** Test tickets for sandbox integrations: one per case developers need to handle. */
export const SANDBOX_EVENT_ID = "EVT-SANDBOX-2027";

export const SANDBOX_FIXTURES: (TicketRecord & { purpose: string })[] = [
  { purpose: "Eligible VIP ticket", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-VIP-001", status: "VALID", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Jane Doe", role: "CEO", organization: "Example Ltd" }, version: 1 },
  { purpose: "Regular ticket (rejected by a VIP-only campaign)", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-REG-001", status: "VALID", categoryId: "cat-regular", categoryName: "Regular", attendee: { name: "John Mwangi", role: "Engineer", organization: "Acme Kenya" }, version: 1 },
  { purpose: "Delegate ticket", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-DEL-001", status: "VALID", categoryId: "cat-delegate", categoryName: "Delegate", attendee: { name: "Amina Hassan", role: "Policy Analyst", organization: "Ministry of ICT" }, version: 1 },
  { purpose: "Checked-in VIP (still eligible)", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-VIP-002", status: "CHECKED_IN", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Peter Otieno", role: "Founder", organization: "Otieno Labs" }, version: 1 },
  { purpose: "Cancelled ticket", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-CAN-001", status: "CANCELLED", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Cancelled Guest" }, version: 1 },
  { purpose: "Refunded ticket", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-REF-001", status: "REFUNDED", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Refunded Guest" }, version: 1 },
  { purpose: "Revoked ticket", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-REV-001", status: "REVOKED", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Revoked Guest" }, version: 1 },
  { purpose: "Transferred ticket (old holder)", externalEventId: SANDBOX_EVENT_ID, externalTicketId: "TKT-TRF-001", status: "TRANSFERRED", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Previous Holder" }, version: 1 },
  { purpose: "Ticket for another event", externalEventId: "EVT-OTHER-2027", externalTicketId: "TKT-OTH-001", status: "VALID", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Other Event Guest" }, version: 1 },
];
