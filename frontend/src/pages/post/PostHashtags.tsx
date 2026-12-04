import { getPostHashtags } from "../../utils/postHashtags";

export default function PostHashtags({ category }: { category?: string | null }) {
  return getPostHashtags(category).map((tag) => <span className="post-hashtag" key={tag}>#{tag}</span>);
}
