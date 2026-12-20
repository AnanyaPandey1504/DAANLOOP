import { usePortalPages } from '@/components/shared/portalNavigation';
import { Link } from 'react-router-dom';
import { PlusCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, PageTitle, QueryContent } from '@/features/operations/OperationsParts';
import { RequestRows } from '../components/RequestRows';
import { useNgoRequestsList } from '../hooks/useNgoRequests';

export function NgoRequestsListPage() {
  const { pages, setPages } = usePortalPages();
  const currentCursor = pages[pages.length - 1];

  const query = useNgoRequestsList(20, currentCursor);
  const nextToken = query.data?.meta?.nextToken;

  const handleNextPage = () => {
    if (nextToken) setPages([...pages, nextToken]);
  };

  const handlePrevPage = () => {
    if (pages.length > 1) setPages(pages.slice(0, -1));
  };

  return (
    <div className="space-y-6">
      <PageTitle
        title="My requests"
        actions={
          <Link to="/ngo/requests/new">
            <Button variant="pine" size="sm">
              <PlusCircle size={15} aria-hidden="true" /> New request
            </Button>
          </Link>
        }
      />

      <div className="portal-card">
        <QueryContent query={query}>
          {({ data }) => data.length ? <RequestRows requests={data} /> : <EmptyState title="No requests yet" />}
        </QueryContent>
      </div>

      {(pages.length > 1 || nextToken) && (
        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            size="sm"
            onClick={handlePrevPage}
            disabled={pages.length <= 1 || query.isLoading}
          >
            Previous
          </Button>
          <span className="font-mono text-xs text-[#59716f]">Page {pages.length}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleNextPage}
            disabled={!nextToken || query.isLoading}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
