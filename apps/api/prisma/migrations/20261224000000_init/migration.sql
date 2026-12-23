-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "spent_hash" CHAR(64),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_profiles" (
    "user_id" UUID NOT NULL,
    "display_name" VARCHAR(40),
    "locale" VARCHAR(5) NOT NULL DEFAULT 'en',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "player_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "game_saves" (
    "user_id" UUID NOT NULL,
    "slot" VARCHAR(8) NOT NULL,
    "stamp" BIGINT NOT NULL,
    "version" INTEGER,
    "state" JSONB,

    CONSTRAINT "game_saves_pkey" PRIMARY KEY ("user_id","slot")
);

-- CreateTable
CREATE TABLE "player_inventory" (
    "user_id" UUID NOT NULL,
    "slot" VARCHAR(8) NOT NULL,
    "position" SMALLINT NOT NULL,
    "item" VARCHAR(40) NOT NULL,

    CONSTRAINT "player_inventory_pkey" PRIMARY KEY ("user_id","slot","position")
);

-- CreateTable
CREATE TABLE "player_choices" (
    "user_id" UUID NOT NULL,
    "slot" VARCHAR(8) NOT NULL,
    "choice" VARCHAR(40) NOT NULL,
    "value" VARCHAR(40) NOT NULL,

    CONSTRAINT "player_choices_pkey" PRIMARY KEY ("user_id","slot","choice")
);

-- CreateTable
CREATE TABLE "chapter_progress" (
    "user_id" UUID NOT NULL,
    "chapter" VARCHAR(40) NOT NULL,
    "reached_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chapter_progress_pkey" PRIMARY KEY ("user_id","chapter")
);

-- CreateTable
CREATE TABLE "discovered_clues" (
    "user_id" UUID NOT NULL,
    "clue" VARCHAR(40) NOT NULL,
    "found_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discovered_clues_pkey" PRIMARY KEY ("user_id","clue")
);

-- CreateTable
CREATE TABLE "unlocked_endings" (
    "user_id" UUID NOT NULL,
    "ending" VARCHAR(40) NOT NULL,
    "reached_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unlocked_endings_pkey" PRIMARY KEY ("user_id","ending")
);

-- CreateTable
CREATE TABLE "achievements" (
    "id" VARCHAR(40) NOT NULL,
    "position" SMALLINT NOT NULL,

    CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_achievements" (
    "user_id" UUID NOT NULL,
    "achievement_id" VARCHAR(40) NOT NULL,
    "unlocked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_achievements_pkey" PRIMARY KEY ("user_id","achievement_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_spent_hash_key" ON "sessions"("spent_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "achievements_position_key" ON "achievements"("position");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_saves" ADD CONSTRAINT "game_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_inventory" ADD CONSTRAINT "player_inventory_user_id_slot_fkey" FOREIGN KEY ("user_id", "slot") REFERENCES "game_saves"("user_id", "slot") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_choices" ADD CONSTRAINT "player_choices_user_id_slot_fkey" FOREIGN KEY ("user_id", "slot") REFERENCES "game_saves"("user_id", "slot") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapter_progress" ADD CONSTRAINT "chapter_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovered_clues" ADD CONSTRAINT "discovered_clues_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unlocked_endings" ADD CONSTRAINT "unlocked_endings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_achievements" ADD CONSTRAINT "player_achievements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_achievements" ADD CONSTRAINT "player_achievements_achievement_id_fkey" FOREIGN KEY ("achievement_id") REFERENCES "achievements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

