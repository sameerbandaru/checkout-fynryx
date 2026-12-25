import { Workspace } from '@/components/workspace/Workspace';

export default async function ComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Workspace sessionId={id} />;
}
