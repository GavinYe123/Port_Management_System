/* frontend/src/pages/NotFound.tsx */
import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <Card>
      <EmptyState
        icon={<Compass className="h-12 w-12 text-text3" strokeWidth={1.25} />}
        title="这个页面不存在"
        description="地址可能输错了，或者这个页面已经挪走。"
        actions={
          <Button variant="primary" onClick={() => navigate('/')}>
            回到总览
          </Button>
        }
      />
    </Card>
  );
}
