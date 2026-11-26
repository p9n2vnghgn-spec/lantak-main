'use client';
import { useRouter } from 'next/navigation';
import { TOUR_EVENT } from '@/lib/onboard';

export default function ReplayTour() {
  const router = useRouter();
  return <button className="btn btn-primary" onClick={() => { router.push('/'); setTimeout(() => dispatchEvent(new Event(TOUR_EVENT)), 400); }}><i className="ph ph-play" />Ulangi tur</button>;
}
