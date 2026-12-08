export default function MemberSelect({ members, name = 'by', label = 'Your name' }:
  { members: { id: number; name: string }[]; name?: string; label?: string }) {
  return (
    <label>{label} *
      <select name={name} defaultValue="" required>
        <option value="" disabled>Choose your name</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  );
}
