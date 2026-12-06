export function participationLabel(status: string | null | undefined, matchStatus?: string): string {
  if (matchStatus === 'cancelled' && status) return '已取消';

  switch (status) {
    case 'pending':
      return '待審核';
    case 'approved':
      return '已接受';
    case 'rejected':
      return '未接受';
    default:
      return '';
  }
}
