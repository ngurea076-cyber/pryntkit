import { Navigate, useParams } from "react-router-dom";

/** Old editor URLs (/editor/:slug, /editor/design/:id) → the restored editor routes. */
export function EditorRedirect() {
  const { slug, id } = useParams();
  return <Navigate to={id ? `/designs/${id}` : `/templates/${slug}/edit`} replace />;
}
