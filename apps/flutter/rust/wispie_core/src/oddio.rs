use serde_json::{json, Value};
pub fn parse(payload: &Value) -> Value {
    let body = &payload["body"];
    if !body.is_object() || !body["data"].is_object() || !body["error"].is_null() {
        return json!({"error":true});
    }
    let data = &body["data"];
    if let Some(url) = data["streamUrl"].as_str() {
        return json!({"streamUrl":url});
    }
    if !["tracks", "featured", "trending", "latest"]
        .iter()
        .any(|key| data[key].is_array())
    {
        return json!({"error":true});
    }
    let mut tracks = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for key in ["tracks", "featured", "trending", "latest"] {
        if let Some(items) = data[key].as_array() {
            for t in items {
                let Some(id) = t["id"].as_str().filter(|s| !s.is_empty()) else {
                    continue;
                };
                if !seen.insert(id) {
                    continue;
                }
                tracks.push(json!({"filename":format!("oddio:{id}"),"source":"oddio","remote_id":id,
                    "title":t["title"],"artist":t["artist"]["name"].as_str().unwrap_or(""),
                    "album":t["album"]["title"].as_str().unwrap_or(""),"url":"",
                    "cover_url":t["artwork"]["url"],"duration":t["durationMs"].as_f64().unwrap_or(0.0)/1000.0}));
            }
        }
    }
    json!({"tracks":tracks, "nextCursor":data["nextCursor"]})
}
