import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit"; //
import { TableKit } from "@tiptap/extension-table";

// 문단과 표를 가로질러 텍스트를 선택하는 동작을 확인하는 실험 화면이다.
export default function TiptapTest() {
  const editor = useEditor({
    extensions: [StarterKit, TableKit],
    content: `<p>첫 문단입니다. 이 문장 중간부터 선택해 보세요.</p>
      <table>
        <tbody>
          <tr><td><p>과목</p></td><td><p>점수</p></td></tr>
          <tr><td><p>수학</p></td><td><p>90</p></td></tr>
        </tbody>
      </table>
      <p>마지막 문단입니다. 이 문장 중간까지 선택해 보세요.</p>`,
  });
  return <EditorContent editor={editor} />;
}
