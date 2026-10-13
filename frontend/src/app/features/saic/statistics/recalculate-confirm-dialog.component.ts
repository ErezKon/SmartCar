import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-recalculate-confirm-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>
      <mat-icon>calculate</mat-icon>
      Recalculate Efficiency?
    </h2>
    <mat-dialog-content>
      <p>
        You have edited session data that affects efficiency calculations
        (e.g. SOC, odometer, or energy values).
      </p>
      <p>
        Would you like the system to recalculate the derived values
        (energy added, distance, and efficiency) based on the updated data?
      </p>
      <p class="hint">
        Choose <strong>Yes</strong> if you changed start/end percentages or odometer readings.<br>
        Choose <strong>No</strong> to save the values exactly as you entered them.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="dialogRef.close(false)">No, save as-is</button>
      <button mat-raised-button color="primary" (click)="dialogRef.close(true)">
        <mat-icon>calculate</mat-icon>
        Yes, recalculate
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    h2[mat-dialog-title] {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .hint {
      font-size: 0.85rem;
      color: rgba(0, 0, 0, 0.54);
      margin-top: 12px;
    }
    mat-dialog-content {
      max-width: 420px;
    }
  `]
})
export class RecalculateConfirmDialogComponent {
  constructor(public dialogRef: MatDialogRef<RecalculateConfirmDialogComponent>) {}
}
