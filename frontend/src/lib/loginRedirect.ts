export const LOGIN_REDIRECT_KEY = 'free2free.loginRedirect';

export function loginRedirect(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') &&
    !value.startsWith('//') && !/[\\\u0000-\u001f\u007f]/.test(value) ? value : '/';
}

export function joinLoginRoute(id: number) {
  return { name: 'Login', query: { redirect: '/matches/' + id + '?join=1' } };
}
