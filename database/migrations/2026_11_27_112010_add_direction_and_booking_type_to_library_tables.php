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
        Schema::table('seat_rows', function (Blueprint $table) {
            $table->string('direction', 10)->default('N')->after('total_columns');
        });

        Schema::table('seats', function (Blueprint $table) {
            $table->string('direction', 10)->default('N')->after('is_walkway');
        });

        Schema::table('students', function (Blueprint $table) {
            $table->string('booking_type', 20)->default('monthly')->after('shift');
        });

        Schema::table('bookings', function (Blueprint $table) {
            $table->string('booking_type', 20)->default('monthly')->after('shift');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropColumn('booking_type');
        });

        Schema::table('students', function (Blueprint $table) {
            $table->dropColumn('booking_type');
        });

        Schema::table('seats', function (Blueprint $table) {
            $table->dropColumn('direction');
        });

        Schema::table('seat_rows', function (Blueprint $table) {
            $table->dropColumn('direction');
        });
    }
};
