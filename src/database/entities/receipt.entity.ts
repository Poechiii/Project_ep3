import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('receipts')
export class Receipt {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer', unique: true, name: 'invoice_id' })
  invoiceId: number;

  @Column({ type: 'integer', name: 'received_by_id' })
  receivedById: number;

  @Column({ type: 'date', name: 'received_on' })
  receivedOn: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: string;
}
