<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Property;
use App\Models\Seat;
use App\Models\SeatRow;
use App\Models\Space;
use App\Models\Student;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase;

class SingleDayAndSeatDirectionTest extends TestCase
{
    use RefreshDatabase;

    private function createLibraryFixture(): array
    {
        $owner = User::factory()->create(['role' => 'vendor']);
        $studentUser = User::factory()->create(['role' => 'customer']);

        $property = Property::create([
            'user_id' => $owner->id,
            'name' => 'Test Study Hall',
            'category' => 'library',
            'city' => 'Jaipur',
            'area' => 'Mansarovar',
            'day_passes' => ['1' => 90],
        ]);

        $space = Space::create([
            'property_id' => $property->id,
            'name' => 'Main Hall',
            'is_ac' => true,
            'type' => 'floor',
            'sort_order' => 1,
            'aisle_position' => 2,
        ]);

        $row = SeatRow::create([
            'space_id' => $space->id,
            'section_name' => 'Main Hall',
            'row_label' => 'Row A',
            'row_order' => 1,
            'total_columns' => 4,
            'direction' => 'N',
        ]);

        $seats = [];
        for ($c = 1; $c <= 4; $c++) {
            $seats[$c] = Seat::create([
                'space_id' => $space->id,
                'seat_row_id' => $row->id,
                'column_index' => $c,
                'seat_number' => 'A'.$c,
                'type' => 'seat',
                'is_walkway' => ($c === 2),
                'direction' => 'N',
                'status' => 'available',
                'price' => 700,
            ]);
        }

        return compact('owner', 'studentUser', 'property', 'space', 'row', 'seats');
    }

    public function test_hall_and_individual_seat_directions_persist_and_return_in_payload(): void
    {
        $f = $this->createLibraryFixture();

        $this->actingAs($f['owner'])
            ->postJson('/api/library/sync', [
                'action' => 'save_hall',
                'payload' => [
                    'property_id' => $f['property']->id,
                    'id' => $f['space']->id,
                    'name' => 'Main Hall',
                    'ac' => true,
                    'rows' => [
                        [
                            'id' => $f['row']->id,
                            'n' => 4,
                            'aisle' => 2,
                            'dir' => 'E',
                            'dirs' => ['3' => 'S'],
                        ],
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.libs.0.halls.0.rows.0.dir', 'E')
            ->assertJsonPath('data.libs.0.halls.0.rows.0.dirs.3', 'S');

        $this->assertSame('E', $f['seats'][1]->fresh()->direction);
        $this->assertSame('S', $f['seats'][3]->fresh()->direction);

        // Update a single seat direction directly from seat modal
        $this->actingAs($f['owner'])
            ->postJson('/api/library/sync', [
                'action' => 'save_seat_direction',
                'payload' => [
                    'property_id' => $f['property']->id,
                    'hall' => $f['space']->id,
                    'seat' => $f['row']->id.':2',
                    'direction' => 'W',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('data.libs.0.halls.0.rows.0.dirs.2', 'W');

        $this->assertSame('W', $f['seats'][2]->fresh()->direction);
    }

    public function test_single_day_booking_request_and_approval_creates_one_day_pass(): void
    {
        $f = $this->createLibraryFixture();
        $passDate = Carbon::today()->toDateString();

        $createRes = $this->actingAs($f['studentUser'])
            ->postJson('/api/library/sync', [
                'action' => 'create_booking',
                'payload' => [
                    'libId' => $f['property']->id,
                    'hall' => $f['space']->id,
                    'seat' => $f['row']->id.':1',
                    'shift' => 'morning',
                    'bookingType' => 'single_day',
                    'name' => 'Aman Verma',
                    'phone' => '9876543210',
                    'exam' => 'UPSC',
                    'start' => $passDate,
                    'fee' => 90,
                ],
            ])
            ->assertOk()
            ->assertJsonPath('success', true);

        $bookingId = $createRes->json('id');
        $booking = Booking::findOrFail($bookingId);
        $this->assertSame('single_day', $booking->booking_type);

        $this->actingAs($f['owner'])
            ->postJson('/api/library/sync', [
                'action' => 'approve_booking',
                'payload' => [
                    'id' => $bookingId,
                    'seat' => $f['row']->id.':1',
                    'hall' => $f['space']->id,
                    'fee' => 90,
                    'start' => $passDate,
                    'paid' => true,
                    'bookingType' => 'single_day',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('success', true);

        $student = Student::where('name', 'Aman Verma')->firstOrFail();
        $this->assertSame('single_day', $student->booking_type);
        $this->assertSame($passDate, $student->joined_on->toDateString());
        $this->assertSame($passDate, $student->paid_until->toDateString());
        $this->assertSame(0.0, $student->pending_fee);

        $payment = Payment::where('student_id', $student->id)->firstOrFail();
        $this->assertSame('day_pass', $payment->payment_type);
        $this->assertSame(0, (int) $payment->months);
        $this->assertEquals(90, (float) $payment->amount);
    }

    public function test_expired_single_day_pass_does_not_keep_seat_occupied(): void
    {
        $f = $this->createLibraryFixture();
        $seat = $f['seats'][4];

        // Create an expired single-day pass from yesterday
        Student::create([
            'property_id' => $f['property']->id,
            'space_id' => $f['space']->id,
            'seat_id' => $seat->id,
            'shift' => 'morning',
            'booking_type' => 'single_day',
            'name' => 'Yesterday Visitor',
            'phone' => '9876500001',
            'monthly_fee' => 90,
            'joined_on' => Carbon::yesterday(),
            'paid_until' => Carbon::yesterday(),
            'status' => 'active',
        ]);

        $seat->refresh();
        $this->assertTrue($seat->isFreeForShift('morning'));

        // Issue a single-day pass for today on seat 1 via save_student
        $this->actingAs($f['owner'])
            ->postJson('/api/library/sync', [
                'action' => 'save_student',
                'payload' => [
                    'property_id' => $f['property']->id,
                    'hall' => $f['space']->id,
                    'seat' => $f['row']->id.':1',
                    'shift' => 'morning',
                    'bookingType' => 'single_day',
                    'name' => 'Today Visitor',
                    'phone' => '9876500002',
                    'fee' => 90,
                    'joined' => Carbon::today()->toDateString(),
                    'paidUntil' => Carbon::today()->toDateString(),
                    'record_day_pass_payment' => true,
                ],
            ])
            ->assertOk()
            ->assertJsonPath('success', true);

        $seat1 = $f['seats'][1]->fresh('students');
        $this->assertFalse($seat1->isFreeForShift('morning'));
    }
}
