-- Technician sign-in and the technician area (T28, D-120).
--
-- A technician record may now point at a TECHNICIAN user (one user per technician), and the
-- technician writes progress updates and issue reports on the jobs assigned to them. Every change
-- here only adds: existing rows, enum values and columns keep their meaning, so an API built before
-- this migration still runs against a database that has it.


-- CreateEnum
CREATE TYPE "work_order_update_kind" AS ENUM ('PROGRESS', 'ISSUE');

-- AlterEnum
ALTER TYPE "role" ADD VALUE 'TECHNICIAN';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "notification_type" ADD VALUE 'JOB_ASSIGNED';
ALTER TYPE "notification_type" ADD VALUE 'JOB_UNASSIGNED';
ALTER TYPE "notification_type" ADD VALUE 'JOB_ISSUE_REPORTED';

-- AlterTable
ALTER TABLE "technicians" ADD COLUMN     "user_id" UUID;

-- CreateTable
CREATE TABLE "work_order_updates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "work_order_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "kind" "work_order_update_kind" NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_updates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_order_updates_work_order_id_created_at_idx" ON "work_order_updates"("work_order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_user_id_key" ON "technicians"("user_id");

-- AddForeignKey
ALTER TABLE "technicians" ADD CONSTRAINT "technicians_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_updates" ADD CONSTRAINT "work_order_updates_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_updates" ADD CONSTRAINT "work_order_updates_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A note says something: not blank, and no longer than the API accepts (WORK_ORDER_UPDATE_RULES).
ALTER TABLE "work_order_updates"
  ADD CONSTRAINT "work_order_updates_message_chk"
    CHECK (btrim("message") <> '' AND char_length("message") <= 1000);
