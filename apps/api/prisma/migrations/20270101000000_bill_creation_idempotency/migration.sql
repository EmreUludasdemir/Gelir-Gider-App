CREATE TABLE "BillCreationRequest" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "billId" TEXT,

    CONSTRAINT "BillCreationRequest_pkey" PRIMARY KEY ("userId", "key"),
    CONSTRAINT "BillCreationRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BillCreationRequest_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BillCreationRequest_billId_key" ON "BillCreationRequest"("billId");
