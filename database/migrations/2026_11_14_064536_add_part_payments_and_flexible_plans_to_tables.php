<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->string('plan_id')->nullable()->after('shift');
            $table->string('start_time')->nullable()->after('plan_id');
            $table->string('end_time')->nullable()->after('start_time');
            $table->decimal('part_paid_balance', 10, 2)->default(0.00)->after('monthly_fee');
            $table->date('balance_due_date')->nullable()->after('paid_until');
        });

        Schema::table('properties', function (Blueprint $table) {
            $table->json('plans')->nullable()->after('shifts');
            $table->decimal('registration_fee', 10, 2)->default(0.00)->after('plans');
            $table->json('day_passes')->nullable()->after('registration_fee');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->string('payment_type')->default('full')->after('mode'); // full, part, balance, registration
            $table->decimal('balance_remaining', 10, 2)->default(0.00)->after('amount');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn(['payment_type', 'balance_remaining']);
        });

        Schema::table('properties', function (Blueprint $table) {
            $table->dropColumn(['plans', 'registration_fee', 'day_passes']);
        });

        Schema::table('students', function (Blueprint $table) {
            $table->dropColumn(['plan_id', 'start_time', 'end_time', 'part_paid_balance', 'balance_due_date']);
        });
    }
};
