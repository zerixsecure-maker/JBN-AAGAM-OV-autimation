import type { Visitor } from '@/lib/data';

export default function VisitorFields({ v, today }: { v?: Visitor; today: string }) {
  return (
    <div className="two">
      <label>Visitor name *<input name="name" defaultValue={v?.name} required maxLength={100} /></label>
      <label>Company name<input name="company" defaultValue={v?.company} maxLength={120} /></label>
      <label>Contact number<input name="phone" type="tel" defaultValue={v?.phone} maxLength={30} /></label>
      <label>Sponsor name<input name="sponsor" defaultValue={v?.sponsor} maxLength={100} /></label>
      <label>Business category<input name="category" defaultValue={v?.category} maxLength={120} /></label>
      <label>Email<input name="email" type="email" defaultValue={v?.email} maxLength={120} /></label>
      <label>Visit date<input name="visit_date" type="date" defaultValue={v?.visit_date ?? today} /></label>
      <label>Visitor said
        <select name="interested" defaultValue={v?.interested ?? 'yes'}>
          <option value="yes">Interested</option>
          <option value="maybe">Not sure yet</option>
          <option value="no">Not interested</option>
        </select>
      </label>
    </div>
  );
}
