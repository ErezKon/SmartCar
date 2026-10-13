import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { SaicChargingSession } from '../../../core/models/saic.models';

export interface EditSessionDialogData {
  session: SaicChargingSession;
}

export interface EditSessionDialogResult {
  fields: Record<string, number | null>;
}

interface SessionFormFields {
  start_soc_pct: number | null;
  end_soc_pct: number | null;
  start_battery_kwh: number | null;
  end_battery_kwh: number | null;
  energy_added_kwh: number | null;
  start_odometer_km: number | null;
  end_odometer_km: number | null;
  distance_since_last_charge_km: number | null;
  energy_used_since_last_charge_kwh: number | null;
  efficiency_kwh_per_100km: number | null;
}

@Component({
  selector: 'app-edit-session-dialog',
  standalone: true,
  imports: [
    CommonModule, FormsModule, MatDialogModule,
    MatFormFieldModule, MatInputModule, MatButtonModule,
    MatIconModule, MatDividerModule,
  ],
  template: `
    <h2 mat-dialog-title>
      <mat-icon>edit</mat-icon>
      Edit Charging Session
    </h2>
    <mat-dialog-content>
      <p class="dialog-subtitle">Session from {{ formatDate(data.session.start_time) }}</p>

      <div class="field-group">
        <h4>SOC (State of Charge)</h4>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Start SOC (%)</mat-label>
            <input matInput type="number" [(ngModel)]="form.start_soc_pct" step="0.1">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>End SOC (%)</mat-label>
            <input matInput type="number" [(ngModel)]="form.end_soc_pct" step="0.1">
          </mat-form-field>
        </div>
      </div>

      <mat-divider></mat-divider>

      <div class="field-group">
        <h4>Odometer</h4>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Start Odometer (km)</mat-label>
            <input matInput type="number" [(ngModel)]="form.start_odometer_km" step="0.1">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>End Odometer (km)</mat-label>
            <input matInput type="number" [(ngModel)]="form.end_odometer_km" step="0.1">
          </mat-form-field>
        </div>
      </div>

      <mat-divider></mat-divider>

      <div class="field-group">
        <h4>Energy</h4>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Start Battery (kWh)</mat-label>
            <input matInput type="number" [(ngModel)]="form.start_battery_kwh" step="0.001">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>End Battery (kWh)</mat-label>
            <input matInput type="number" [(ngModel)]="form.end_battery_kwh" step="0.001">
          </mat-form-field>
        </div>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Energy Added (kWh)</mat-label>
            <input matInput type="number" [(ngModel)]="form.energy_added_kwh" step="0.001">
          </mat-form-field>
        </div>
      </div>

      <mat-divider></mat-divider>

      <div class="field-group">
        <h4>Driving Stats</h4>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Distance Since Last Charge (km)</mat-label>
            <input matInput type="number" [(ngModel)]="form.distance_since_last_charge_km" step="0.1">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Energy Used Since Last Charge (kWh)</mat-label>
            <input matInput type="number" [(ngModel)]="form.energy_used_since_last_charge_kwh" step="0.001">
          </mat-form-field>
        </div>
        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>Efficiency (kWh/100km)</mat-label>
            <input matInput type="number" [(ngModel)]="form.efficiency_kwh_per_100km" step="0.1">
          </mat-form-field>
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-raised-button color="primary" (click)="save()" [disabled]="!hasChanges()">
        <mat-icon>save</mat-icon>
        Save
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    h2[mat-dialog-title] {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dialog-subtitle {
      color: rgba(0, 0, 0, 0.54);
      margin: 0 0 16px 0;
      font-size: 0.9rem;
    }
    .field-group {
      padding: 12px 0;
      h4 {
        margin: 0 0 8px 0;
        font-weight: 500;
        color: rgba(0, 0, 0, 0.7);
      }
    }
    .field-row {
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
      mat-form-field {
        flex: 1;
        min-width: 180px;
      }
    }
    mat-dialog-content {
      min-width: 450px;
      max-height: 70vh;
    }
    mat-divider {
      margin: 4px 0;
    }
  `]
})
export class EditSessionDialogComponent {
  form: SessionFormFields;
  private original: SessionFormFields;

  constructor(
    public dialogRef: MatDialogRef<EditSessionDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: EditSessionDialogData
  ) {
    const s = data.session;
    this.form = {
      start_soc_pct: s.start_soc_pct,
      end_soc_pct: s.end_soc_pct,
      start_battery_kwh: s.start_battery_kwh,
      end_battery_kwh: s.end_battery_kwh,
      energy_added_kwh: s.energy_added_kwh,
      start_odometer_km: s.start_odometer_km,
      end_odometer_km: s.end_odometer_km,
      distance_since_last_charge_km: s.distance_since_last_charge_km,
      energy_used_since_last_charge_kwh: s.energy_used_since_last_charge_kwh,
      efficiency_kwh_per_100km: s.efficiency_kwh_per_100km,
    };
    this.original = { ...this.form };
  }

  hasChanges(): boolean {
    const keys = Object.keys(this.form) as (keyof SessionFormFields)[];
    return keys.some(k => this.form[k] !== this.original[k]);
  }

  getChangedFields(): Record<string, number | null> {
    const changed: Record<string, number | null> = {};
    const keys = Object.keys(this.form) as (keyof SessionFormFields)[];
    for (const key of keys) {
      if (this.form[key] !== this.original[key]) {
        changed[key] = this.form[key];
      }
    }
    return changed;
  }

  save(): void {
    const result: EditSessionDialogResult = {
      fields: this.getChangedFields(),
    };
    this.dialogRef.close(result);
  }

  formatDate(dateStr: string): string {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
}
