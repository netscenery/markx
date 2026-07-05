# Mermaid Test

## Flow Chart

```mermaid
graph TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Action 1]
    B -->|No| D[Action 2]
    C --> E[End]
    D --> E
```

## Sequence Diagram

```mermaid
sequenceDiagram
    participant U as User
    participant V as Viewer
    participant S as Server
    U->>V: Open file
    V->>S: POST /api/parse
    S-->>V: Mirror JSON
    V-->>U: Render document
```

## Regular Code

```go
func main() {
    fmt.Println("Hello, World!")
}
```
