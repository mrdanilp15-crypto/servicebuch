-- CreateTable
CREATE TABLE "Part" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "serviceEntryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "partNumber" TEXT,
    "manufacturer" TEXT,
    "quantity" REAL NOT NULL DEFAULT 1,
    "price" REAL,
    CONSTRAINT "Part_serviceEntryId_fkey" FOREIGN KEY ("serviceEntryId") REFERENCES "ServiceEntry" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "serviceEntryId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "date" DATETIME NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_serviceEntryId_fkey" FOREIGN KEY ("serviceEntryId") REFERENCES "ServiceEntry" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vehicleId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "source" TEXT NOT NULL DEFAULT 'WORKSHOP',
    "createdByName" TEXT,
    "attachmentId" TEXT,
    "serviceEntryId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Task_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vehicleId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'SONSTIGES',
    "attachmentId" TEXT NOT NULL,
    "expiresAt" DATETIME,
    "reminderRuleId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Document_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
-- Nur Spalten ergänzen: kein Neuaufbau von "ServiceEntry" (daran hängen per Fremdschlüssel
-- Anhänge und Kilometerstände, die dabei nicht angefasst werden sollen).
ALTER TABLE "ServiceEntry" ADD COLUMN "laborHours" REAL;
ALTER TABLE "ServiceEntry" ADD COLUMN "billed" BOOLEAN NOT NULL DEFAULT false;


-- CreateIndex
CREATE INDEX "Part_serviceEntryId_idx" ON "Part"("serviceEntryId");

-- CreateIndex
CREATE INDEX "Payment_serviceEntryId_idx" ON "Payment"("serviceEntryId");

-- CreateIndex
CREATE INDEX "Task_vehicleId_idx" ON "Task"("vehicleId");

-- CreateIndex
CREATE INDEX "Document_vehicleId_idx" ON "Document"("vehicleId");

