-- 기존 댓글은 유지하고 답글을 연결할 부모 댓글 열을 추가한다.
ALTER TABLE post_comments
    ADD COLUMN parent_comment_id BIGINT NULL,
    ADD CONSTRAINT fk_post_comments_parent
        FOREIGN KEY (parent_comment_id) REFERENCES post_comments(id) ON DELETE CASCADE;
