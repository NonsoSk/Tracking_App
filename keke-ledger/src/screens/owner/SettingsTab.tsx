import { Copy, Download, LogOut, MessageCircle, Plus, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import { APP_NAME, IS_PREVIEW_BUILD } from '../../config';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { formatLong, formatShort, nextWeekday, WEEKDAYS, weekday } from '../../domain/dates';
import { rateFor } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Member, Snapshot, Vehicle } from '../../domain/types';
import { AmountInput } from '../../ui/AmountInput';
import { whatsappLink } from '../../ui/bits';
import { KekeLogo } from '../../ui/KekeMark';
import { Sheet } from '../../ui/Sheet';
import { TopBar } from '../TopBar';

export function SettingsTab() {
  const { snapshot, run, demo, cloud, reload, me } = useReady();
  const ledgers = useLedgers();
  const [name, setName] = useState(snapshot.business.name);
  const [payout, setPayout] = useState(snapshot.business.payoutLabel);
  const [vehicle, setVehicle] = useState<Vehicle | 'new' | null>(null);
  const [member, setMember] = useState<Member | 'new' | null>(null);
  const [erasing, setErasing] = useState(false);
  const managers = snapshot.members.filter((m) => m.role === 'manager');
  const dirty = name !== snapshot.business.name || payout !== snapshot.business.payoutLabel;

  return (
    <>
      <TopBar title="Settings" eyebrow={snapshot.business.name} />
      <div className="screen">
        <section className="card">
          <div className="card-head">
            <h2>Business</h2>
          </div>
          <div className="field">
            <label htmlFor="biz-name">Business name</label>
            <input id="biz-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div className="field">
            <label htmlFor="biz-payout">Where the money is sent</label>
            <input
              id="biz-payout"
              className="input"
              value={payout}
              onChange={(e) => setPayout(e.target.value)}
              placeholder="e.g. OPay · 0812 *** 4567"
              maxLength={80}
            />
            <span className="hint">Your manager sees this on the pay screen.</span>
          </div>
          {dirty && (
            <button
              className="btn btn-dark"
              onClick={() => run((b) => b.updateBusiness(snapshot.business.id, { name: name.trim() || snapshot.business.name, payoutLabel: payout.trim() }), 'Saved')}
            >
              Save
            </button>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Kekes</h2>
            <button className="btn btn-sm btn-soft" onClick={() => setVehicle('new')}>
              <Plus /> Add keke
            </button>
          </div>
          <div className="list">
            {ledgers.map(({ vehicle: v }) => (
              <button key={v.id} className="list-item" onClick={() => setVehicle(v)}>
                <div className="icon-badge keke">
                  <KekeLogo size={28} />
                </div>
                <div className="grow">
                  <div className="title">
                    {v.name}
                    {v.plate ? <span className="muted small"> · {v.plate}</span> : null}
                  </div>
                  <div className="sub">
                    {naira(rateFor(v, '9999-12-31'))} every{' '}
                    {WEEKDAYS[weekday(v.firstDueDate)]} · cost {naira(v.purchaseCost)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>People who remit</h2>
            <button className="btn btn-sm btn-soft" onClick={() => setMember('new')}>
              <Plus /> Add
            </button>
          </div>
          <div className="list">
            {managers.length === 0 && <p className="muted small">Add the person who sends you the weekly money.</p>}
            {managers.map((m) => (
              <button key={m.id} className="list-item" onClick={() => setMember(m)}>
                <div className="icon-badge">
                  <UserRound />
                </div>
                <div className="grow">
                  <div className="title">{m.name}</div>
                  <div className="sub">
                    {m.phone || 'No phone number'} ·{' '}
                    {snapshot.vehicles.filter((v) => v.managerId === m.id && !v.archived).map((v) => v.name).join(', ') || 'No keke'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Your records</h2>
          </div>
          {!IS_PREVIEW_BUILD && (
            <button className="btn btn-soft" onClick={() => exportCsv(snapshot)}>
              <Download /> Download as a spreadsheet (CSV)
            </button>
          )}
          {demo && (
            <>
              <p className="small muted">
                This version keeps your records on this phone only. To let your manager use their own phone, put {APP_NAME} online (see the setup guide).
              </p>
              {!erasing ? (
                <button className="btn btn-ghost" onClick={() => setErasing(true)}>
                  <Trash2 /> Erase everything on this phone
                </button>
              ) : (
                <div className="card flat">
                  <p>
                    <b>Erase all records?</b> This can’t be undone.
                  </p>
                  <div className="btn-row">
                    <button className="btn btn-soft" onClick={() => setErasing(false)}>
                      Keep them
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={async () => {
                        demo.reset();
                        await reload();
                      }}
                    >
                      Erase
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {cloud && (
            <button className="btn btn-ghost" onClick={async () => { await cloud.signOut(); await reload(); }}>
              <LogOut /> Sign out
            </button>
          )}
        </section>

        <p className="small muted" style={{ textAlign: 'center', padding: '4px 0 12px' }}>
          {APP_NAME} · signed in as {me.name} (owner)
        </p>
      </div>

      {vehicle && <VehicleSheet vehicle={vehicle === 'new' ? null : vehicle} managers={managers} onClose={() => setVehicle(null)} />}
      {member && <MemberSheet member={member === 'new' ? null : member} onClose={() => setMember(null)} />}
    </>
  );
}

function VehicleSheet({ vehicle, managers, onClose }: { vehicle: Vehicle | null; managers: Member[]; onClose: () => void }) {
  const { run, snapshot, today, backend } = useReady();
  const ledgers = useLedgers();
  const ledger = ledgers.find((l) => l.vehicle.id === vehicle?.id);
  const currentRate = vehicle ? rateFor(vehicle, ledger?.nextDue ?? today) : 60_000;
  const [name, setName] = useState(vehicle?.name ?? `Keke ${snapshot.vehicles.length + 1}`);
  const [plate, setPlate] = useState(vehicle?.plate ?? '');
  const [amount, setAmount] = useState<number | null>(currentRate);
  const [firstDue, setFirstDue] = useState<ISODate>(vehicle?.firstDueDate ?? nextWeekday(today, 6));
  const [grace, setGrace] = useState(vehicle?.graceDays ?? 1);
  const [cost, setCost] = useState<number | null>(vehicle?.purchaseCost ?? null);
  const [managerId, setManagerId] = useState<string | null>(vehicle?.managerId ?? managers[0]?.id ?? null);
  const [error, setError] = useState('');
  const rateChanged = vehicle && amount !== currentRate;
  const changeFrom = ledger?.nextDue ?? firstDue;

  const save = async () => {
    if (!amount) return setError('Enter the weekly amount.');
    const base = { name: name.trim() || 'Keke', plate: plate.trim() || null, graceDays: grace, purchaseCost: cost ?? 0, managerId };
    const ok = await run(async (b) => {
      if (!vehicle) {
        await b.addVehicle(snapshot.business.id, { ...base, firstDueDate: firstDue, rates: [{ from: firstDue, amount }] });
      } else {
        const rates = rateChanged ? [...vehicle.rates.filter((r) => r.from < changeFrom), { from: changeFrom, amount }] : vehicle.rates;
        await b.updateVehicle(vehicle.id, { ...base, businessId: vehicle.businessId, firstDueDate: firstDue, rates });
      }
    }, vehicle ? 'Keke updated' : 'Keke added');
    if (ok) onClose();
  };

  return (
    <Sheet
      title={vehicle ? vehicle.name : 'Add a keke'}
      onClose={onClose}
      actions={
        <>
          {error && <p className="form-error">{error}</p>}
          <button className="btn btn-primary btn-block" onClick={save}>
            Save
          </button>
          {vehicle && (
            <button
              className="btn btn-ghost btn-block"
              onClick={async () => {
                const ok = await run((b) => b.updateVehicle(vehicle.id, { archived: true }), `${vehicle.name} removed`, () =>
                  backend.updateVehicle(vehicle.id, { archived: false }),
                );
                if (ok) onClose();
              }}
            >
              <Trash2 /> Sold or retired? Remove it
            </button>
          )}
        </>
      }
    >
      <div className="btn-row">
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label htmlFor="v-name">Name</label>
          <input id="v-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </div>
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label htmlFor="v-plate">Plate number</label>
          <input id="v-plate" className="input" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="LSR 123 XY" maxLength={20} />
        </div>
      </div>
      <AmountInput label="Weekly amount" value={amount} onChange={setAmount} quick={[50_000, 60_000, 70_000]} />
      {rateChanged && (
        <p className="small" style={{ color: 'var(--wait)' }}>
          The new amount starts from the week due {formatShort(changeFrom)}. Earlier weeks keep {naira(currentRate)}.
        </p>
      )}
      <div className="field">
        <label htmlFor="v-first">First payment day</label>
        <input id="v-first" type="date" className="input" value={firstDue} onChange={(e) => e.target.value && setFirstDue(e.target.value)} />
        <span className="hint">
          {formatLong(firstDue)}. Payment is due every {WEEKDAYS[weekday(firstDue)]} after that.
        </span>
      </div>
      <div className="field">
        <span className="label">Extra days before a week counts as late</span>
        <div className="chips">
          {[0, 1, 2, 3].map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={grace === g} onClick={() => setGrace(g)}>
              {g === 0 ? 'None' : `${g} day${g > 1 ? 's' : ''}`}
            </button>
          ))}
        </div>
      </div>
      <AmountInput label="What did it cost to get on the road?" value={cost} onChange={setCost} />
      <p className="hint small muted" style={{ marginTop: -8 }}>
        The keke plus papers and anything else at the start. Only you can see this.
      </p>
      <div className="field">
        <span className="label">Who manages it?</span>
        <div className="chips">
          {managers.map((m) => (
            <button key={m.id} type="button" className="chip" aria-pressed={managerId === m.id} onClick={() => setManagerId(m.id)}>
              {m.name}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={managerId === null} onClick={() => setManagerId(null)}>
            No one yet
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { run, snapshot, backend, demo, toast } = useReady();
  const [name, setName] = useState(member?.name ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [link, setLink] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    const ok = await run(async (b) => {
      if (member) await b.updateMember(member.id, { name: name.trim(), phone: phone.trim() || null });
      else await b.addMember(snapshot.business.id, name.trim(), phone.trim() || null);
    }, 'Saved');
    if (ok) onClose();
  };

  const makeLink = async () => {
    if (!member) return;
    setMaking(true);
    try {
      setLink(await backend.inviteLink(member.id));
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setMaking(false);
    }
  };

  const inviteText = link
    ? `Hello ${member?.name}, this is the ${APP_NAME} app for ${snapshot.business.name}. Open this link on your phone once, then tap the yellow button each time you send the weekly money: ${link}`
    : '';

  return (
    <Sheet
      title={member ? member.name : 'Add someone who remits'}
      onClose={onClose}
      actions={
        <button className="btn btn-primary btn-block" onClick={save} disabled={!name.trim()}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="m-name">Name</label>
        <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      <div className="field">
        <label htmlFor="m-phone">Phone (for WhatsApp)</label>
        <input id="m-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" maxLength={20} />
      </div>
      {member && (
        <div className="card flat">
          <b>Put the app on {member.name}’s phone</b>
          {demo ? (
            <p className="small muted">
              In the online version you send {member.name} a one-time link on WhatsApp. They open it once and they’re in: no password, no email. Until then, use the
              view switch at the top to see what they see.
            </p>
          ) : link ? (
            <>
              <code style={{ wordBreak: 'break-all', fontSize: 13 }}>{link}</code>
              <div className="btn-row">
                <a className="btn btn-good" href={whatsappLink(phone || member.phone, inviteText)} target="_blank" rel="noreferrer">
                  <MessageCircle /> Send on WhatsApp
                </a>
                <button
                  className="btn btn-soft"
                  onClick={() =>
                    navigator.clipboard.writeText(link).then(
                      () => toast('Link copied'),
                      () => toast('Could not copy. Press and hold the link to copy it.', 'info'),
                    )
                  }
                >
                  <Copy /> Copy link
                </button>
              </div>
              <p className="small muted">The link works once and expires in 14 days. If {member.name} changes phone, make a new one.</p>
            </>
          ) : (
            <>
              <p className="small muted">They open a link once. No password, no email.</p>
              <button className="btn btn-dark" onClick={makeLink} disabled={making}>
                <MessageCircle /> {making ? 'Making link…' : 'Make an invite link'}
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(s: Snapshot) {
  const vName = (id: string) => s.vehicles.find((v) => v.id === id)?.name ?? '';
  const who = (id: string) => s.members.find((m) => m.id === id)?.name ?? '';
  const rows: unknown[][] = [['type', 'keke', 'week due', 'date', 'amount', 'category', 'status', 'method', 'by', 'note']];
  for (const p of s.payments) rows.push(['payment', vName(p.vehicleId), p.weekDue, p.paidOn, p.amount, '', p.status, p.method, who(p.recordedBy), p.note]);
  for (const e of s.expenses)
    rows.push(['expense', vName(e.vehicleId), e.deductedFromWeek ?? '', e.spentOn, e.amount, e.category, e.status, '', who(e.recordedBy), e.note]);
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${s.business.name.replace(/[^\w]+/g, '-').toLowerCase()}-records.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
