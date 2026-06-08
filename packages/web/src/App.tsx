import { Editor } from "./editor/Editor";

export default function App() {
  return (
    <div className="flex h-screen">
      <aside className="w-56 bg-white border-r border-gray-200 p-4 flex flex-col gap-2">
        <h1 className="text-lg font-bold text-gray-800">Crosspost</h1>
        <button className="text-left px-3 py-2 rounded hover:bg-gray-100 text-sm">
          + 新建文章
        </button>
      </aside>
      <main className="flex-1 p-6">
        <Editor />
      </main>
    </div>
  );
}