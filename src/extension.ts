import * as vscode from 'vscode';
import axios from 'axios';

let ollama: OllamaClient;

export function activate(context: vscode.ExtensionContext) {
    ollama = new OllamaClient();
    
    // Register suggestion command
    const suggestCommand = vscode.commands.registerCommand('crux-assistant.suggest', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;
        
        const selection = editor.selection;
        const currentLine = editor.document.lineAt(selection.start.line).text;
        const beforeCursor = currentLine.substring(0, selection.start.character);
        
        if (beforeCursor.trim().length === 0) return;
        
        try {
            const suggestion = await ollama.getSuggestion(beforeCursor, getContext(editor));
            
            if (suggestion) {
                await editor.edit(editBuilder => {
                    editBuilder.insert(selection.start, suggestion);
                });
            }
        } catch (error) {
            vscode.window.showErrorMessage(`CRUX Assistant error: ${error}`);
        }
    });
    
    // Auto-trigger on typing
    vscode.workspace.onDidChangeTextDocument(async (event) => {
        const editor = vscode.window.activeTextEditor;
        if (!editor || event.document !== editor.document) return;
        
        const change = event.contentChanges[0];
        if (!change || change.text !== ' ') return; // Only trigger on space
        
        const line = editor.document.lineAt(change.range.start.line).text;
        if (shouldTriggerSuggestion(line)) {
            await vscode.commands.executeCommand('crux-assistant.suggest');
        }
    });
    
    context.subscriptions.push(suggestCommand);
}

function getContext(editor: vscode.TextEditor): string {
    const document = editor.document;
    const currentLine = editor.selection.start.line;
    
    // Get surrounding context (10 lines before/after)
    const startLine = Math.max(0, currentLine - 10);
    const endLine = Math.min(document.lineCount - 1, currentLine + 10);
    
    let context = '';
    for (let i = startLine; i <= endLine; i++) {
        context += document.lineAt(i).text + '\n';
    }
    
    return context;
}

function shouldTriggerSuggestion(line: string): boolean {
    return line.includes('fn ') || 
           line.includes('struct ') || 
           line.includes('impl ') ||
           line.includes('async ') ||
           line.includes('// TODO');
}

class OllamaClient {
    private baseUrl = 'http://localhost:11434';
    
    async getSuggestion(partialCode: string, context: string): Promise<string | null> {
        try {
            const prompt = this.buildPrompt(partialCode, context);
            
            const response = await axios.post(`${this.baseUrl}/api/generate`, {
                model: 'qwen2.5-coder:3b',
                prompt,
                stream: false
            }, { timeout: 5000 });
            
            if (response.data?.response) {
                return this.cleanSuggestion(response.data.response);
            }
            
            return null;
        } catch (error) {
            console.error('Ollama request failed:', error);
            return null;
        }
    }
    
    private buildPrompt(partialCode: string, context: string): string {
        return `You are a Rust coding assistant. Complete this code based on the context.

Context:
${context}

Complete this line:
${partialCode}

Provide only the completion, no explanations:`;
    }
    
    private cleanSuggestion(suggestion: string): string {
        // Clean up the response
        return suggestion
            .split('\n')[0] // First line only
            .replace(/^[^a-zA-Z0-9_]*/, '') // Remove leading punctuation
            .trim();
    }
}

export function deactivate() {}