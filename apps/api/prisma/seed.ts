import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";
import { ivrPrompt, welcomeMessage } from "../src/lib/security";

const prisma = new PrismaClient();

// Development-only seed data for local QA and demos. The frontend never imports
// these records as fallback data; live screens read from API/database responses.
async function main() {
  const passwordHash = await hashPassword("ChangeMe@123");

  const sales = await prisma.department.upsert({
    where: { name: "Sales" },
    update: {},
    create: {
      name: "Sales",
      description: "New business inquiries, proposals, and callbacks.",
      transferNumber: process.env.OMNIDIMENSION_TRANSFER_SALES_NUMBER ?? "+918750200543",
      fallbackNumber: process.env.DEFAULT_COMPANY_NUMBER ?? "+918750200543",
      workingHours: "Mon-Sat 10:00-19:00 IST"
    }
  });

  const support = await prisma.department.upsert({
    where: { name: "Support" },
    update: {},
    create: {
      name: "Support",
      description: "Project support, technical support, and service issues.",
      transferNumber: process.env.OMNIDIMENSION_TRANSFER_SUPPORT_NUMBER ?? "+918750200543",
      fallbackNumber: process.env.DEFAULT_COMPANY_NUMBER ?? "+918750200543",
      workingHours: "Mon-Sat 10:00-19:00 IST"
    }
  });

  const billing = await prisma.department.upsert({
    where: { name: "Billing" },
    update: {},
    create: {
      name: "Billing",
      description: "Billing questions without collecting sensitive payment credentials.",
      transferNumber: process.env.OMNIDIMENSION_TRANSFER_BILLING_NUMBER ?? "+918750200543",
      fallbackNumber: process.env.DEFAULT_COMPANY_NUMBER ?? "+918750200543",
      workingHours: "Mon-Sat 10:00-18:00 IST"
    }
  });

  const complaint = await prisma.department.upsert({
    where: { name: "Complaint" },
    update: {},
    create: {
      name: "Complaint",
      description: "Complaint registration, escalations, and urgent follow-up.",
      transferNumber: process.env.OMNIDIMENSION_TRANSFER_COMPLAINT_NUMBER ?? "+918750200543",
      fallbackNumber: process.env.DEFAULT_COMPANY_NUMBER ?? "+918750200543",
      workingHours: "Mon-Sat 10:00-19:00 IST"
    }
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@customersupportteam.com" },
    update: {},
    create: {
      name: "Customer Support Team Super Admin",
      email: "admin@customersupportteam.com",
      phone: "+918750200543",
      passwordHash,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      agentStatus: { create: { status: "AVAILABLE" } }
    }
  });

  const supportAgent = await prisma.user.upsert({
    where: { email: "support.agent@customersupportteam.com" },
    update: {},
    create: {
      name: "Aarav Sharma",
      email: "support.agent@customersupportteam.com",
      phone: "+919810000001",
      passwordHash,
      role: "SUPPORT_AGENT",
      departmentId: support.id,
      status: "ACTIVE",
      agentStatus: { create: { status: "AVAILABLE" } }
    }
  });

  await prisma.user.upsert({
    where: { email: "sales.agent@customersupportteam.com" },
    update: {},
    create: {
      name: "Naina Verma",
      email: "sales.agent@customersupportteam.com",
      phone: "+919810000002",
      passwordHash,
      role: "SALES_AGENT",
      departmentId: sales.id,
      status: "ACTIVE",
      agentStatus: { create: { status: "AVAILABLE" } }
    }
  });

  await prisma.user.upsert({
    where: { email: "billing.agent@customersupportteam.com" },
    update: {},
    create: {
      name: "Kabir Malhotra",
      email: "billing.agent@customersupportteam.com",
      phone: "+919810000003",
      passwordHash,
      role: "BILLING_AGENT",
      departmentId: billing.id,
      status: "ACTIVE",
      agentStatus: { create: { status: "AWAY" } }
    }
  });

  const customerA = await prisma.customer.upsert({
    where: { phone: "+919999111222" },
    update: {},
    create: {
      name: "Priya Kapoor",
      phone: "+919999111222",
      whatsapp: "+919999111222",
      email: "priya@example.com",
      businessName: "Kapoor Interiors",
      businessType: "Interior Design",
      city: "Delhi",
      serviceType: "Website development",
      notes: "Prefers afternoon callbacks."
    }
  });

  const customerB = await prisma.customer.upsert({
    where: { phone: "+919888333444" },
    update: {},
    create: {
      name: "Rohan Mehta",
      phone: "+919888333444",
      email: "rohan@example.com",
      businessName: "Mehta Foods",
      businessType: "Cloud kitchen",
      city: "Noida",
      serviceType: "Digital marketing"
    }
  });

  const inboundCall = await prisma.call.upsert({
    where: { omniCallId: "seed-inbound-001" },
    update: {},
    create: {
      omniCallId: "seed-inbound-001",
      provider: "omnidimension",
      direction: "INBOUND",
      fromNumber: customerA.phone,
      toNumber: "+918750200543",
      customerId: customerA.id,
      agentId: supportAgent.id,
      departmentId: complaint.id,
      status: "COMPLETED",
      duration: 365,
      transcript: "Natasha: How may I assist you today?\nCustomer: My website contact form is not working.",
      aiSummary: "Customer reported that the website contact form is not working and requested urgent support.",
      outcome: "COMPLAINT_CREATED"
    }
  });

  await prisma.ticket.upsert({
    where: { ticketNumber: "CST-2026-00001" },
    update: {},
    create: {
      ticketNumber: "CST-2026-00001",
      customerId: customerA.id,
      callId: inboundCall.id,
      departmentId: complaint.id,
      assignedAgentId: supportAgent.id,
      category: "WEBSITE_ISSUE",
      priority: "HIGH",
      status: "IN_PROGRESS",
      subject: "Website contact form not working",
      description: "Customer says the website contact form stopped sending leads after the last update.",
      internalNotes: "AI complaint classification: Website issue. Callback requested today after 4 PM."
    }
  });

  await prisma.ticket.upsert({
    where: { ticketNumber: "CST-2026-00002" },
    update: {},
    create: {
      ticketNumber: "CST-2026-00002",
      customerId: customerB.id,
      departmentId: sales.id,
      assignedAgentId: null,
      category: "DIGITAL_MARKETING_ISSUE",
      priority: "MEDIUM",
      status: "OPEN",
      subject: "Campaign performance review callback",
      description: "Customer wants a callback to discuss lead quality and campaign optimization."
    }
  });

  const menu = await prisma.iVRMenu.upsert({
    where: { id: "seed-main-ivr" },
    update: {
      name: "Main Customer Support Team IVR",
      greetingMessage: welcomeMessage,
      noInputMessage: "I did not hear your selection. Please say Sales, Support, Billing, Complaint, or Representative.",
      invalidInputMessage: "I am sorry, that option is not available. Please choose from the menu.",
      isActive: true
    },
    create: {
      id: "seed-main-ivr",
      name: "Main Customer Support Team IVR",
      greetingMessage: welcomeMessage,
      noInputMessage: "I did not hear your selection. Please say Sales, Support, Billing, Complaint, or Representative.",
      invalidInputMessage: "I am sorry, that option is not available. Please choose from the menu.",
      isActive: true
    }
  });

  await prisma.iVROption.deleteMany({ where: { ivrMenuId: menu.id } });
  await prisma.iVROption.createMany({
    data: [
      { ivrMenuId: menu.id, digit: "1", voiceKeyword: "Sales", label: "Sales Department", actionType: "ROUTE_DEPARTMENT", targetDepartmentId: sales.id },
      { ivrMenuId: menu.id, digit: "2", voiceKeyword: "Support", label: "Project Support", actionType: "ROUTE_DEPARTMENT", targetDepartmentId: support.id },
      { ivrMenuId: menu.id, digit: "3", voiceKeyword: "Billing", label: "Billing Department", actionType: "ROUTE_DEPARTMENT", targetDepartmentId: billing.id },
      { ivrMenuId: menu.id, digit: "4", voiceKeyword: "Complaint", label: "Complaint Desk", actionType: "ROUTE_DEPARTMENT", targetDepartmentId: complaint.id },
      { ivrMenuId: menu.id, digit: "0", voiceKeyword: "Representative", label: "General Agent Queue", actionType: "HUMAN_QUEUE", targetPhoneNumber: "+918750200543" }
    ]
  });

  await prisma.voiceAgentPrompt.upsert({
    where: { id: "seed-global-voice-agent-prompt" },
    update: {
      title: "Default Customer Support Team Prompt",
      departmentId: null,
      language: "en",
      tone: "Professional",
      greetingMessage:
        "Thank you for calling Customer Support Team. I am your AI support assistant. Please tell me how I can help you today.",
      systemPrompt:
        "Listen to the caller, identify whether they need sales, support, billing, or complaint help, collect only necessary details, and keep the conversation concise and professional.",
      fallbackMessage: "Please leave your message after the tone and our team will follow up.",
      transferInstruction: "If the customer needs a person, explain that the team will route the call to the right department.",
      isActive: true
    },
    create: {
      id: "seed-global-voice-agent-prompt",
      title: "Default Customer Support Team Prompt",
      departmentId: null,
      language: "en",
      tone: "Professional",
      greetingMessage:
        "Thank you for calling Customer Support Team. I am your AI support assistant. Please tell me how I can help you today.",
      systemPrompt:
        "Listen to the caller, identify whether they need sales, support, billing, or complaint help, collect only necessary details, and keep the conversation concise and professional.",
      fallbackMessage: "Please leave your message after the tone and our team will follow up.",
      transferInstruction: "If the customer needs a person, explain that the team will route the call to the right department.",
      isActive: true
    }
  });

  await prisma.auditLog.create({
    data: {
      userId: admin.id,
      action: "SEED_DEVELOPMENT_DATA",
      entityType: "System",
      metadata: {
        ivrPrompt,
        defaultAdmin: "admin@customersupportteam.com"
      }
    }
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log("Seed data created. Default admin: admin@customersupportteam.com / ChangeMe@123");
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
