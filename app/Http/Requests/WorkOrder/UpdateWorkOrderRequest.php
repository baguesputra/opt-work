<?php

namespace App\Http\Requests\WorkOrder;

use App\WorkOrderCategory;
use App\WorkOrderIncidentType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Edit / revisi WO sebelum ditugaskan atau saat ditolak unit pengaju.
 */
class UpdateWorkOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:255'],
            'description' => ['required', 'string', 'max:5000'],
            'location' => ['nullable', 'string', 'max:255'],
            'location_id' => ['nullable', 'uuid'],
            'location_detail' => ['nullable', 'string', 'max:160'],
            'category' => ['required', Rule::enum(WorkOrderCategory::class)],
            'incident_type' => ['nullable', Rule::enum(WorkOrderIncidentType::class)],
            'loss_impact_type' => ['nullable', 'string', Rule::in(WorkOrderIncidentType::lossImpactValues())],
            'estimated_loss_amount' => ['nullable', 'integer', 'min:0', 'max:999999999999'],
            'loss_impact_notes' => ['nullable', 'string', 'max:255'],
            'target_tenant_id' => ['nullable', 'string', Rule::exists('tenants', 'id')],
            'target_department_id' => ['nullable', 'uuid'],
            'target_division_id' => ['nullable', 'uuid'],
            'work_type_id' => ['nullable', 'uuid', Rule::exists('work_types', 'id')],
            'damage_type' => ['nullable', 'string', 'max:120'],
            'personnel_count' => ['nullable', 'integer', 'min:1', 'max:500'],
        ];
    }
}
