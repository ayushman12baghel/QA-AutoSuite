

```


```java
package dummy_backend;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class UserControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void testGetUserById_ValidId() {
        mockMvc.perform(get("/api/users/123")
                .contentType(MediaType.TEXT_PLAIN))
                .andExpect(status().isOk())
                .andExpect(content().string("User Data for 123"));
    }

    @Test
    void testGetUserById_NullId() {
        mockMvc.perform(get("/api/users/")
                .contentType(MediaType.TEXT_PLAIN))
                .andExpect(status().isBadRequest())
                .andExpect(content().string("ID cannot be empty"));
    }

    @Test
    void testGetUserById_EmptyId() {
        mockMvc.perform(get("/api/users/")
                .contentType(MediaType.TEXT_PLAIN))
                .andExpect(status().isBadRequest())
                .andExpect(content().string("ID cannot be empty"));
    }

    @Test
    void testGetUserById_NotFound() {
        mockMvc.perform(get("/api/users/999")
                .contentType(MediaType.TEXT_PLAIN))
                .andExpect(status().isNotFound())
                .andExpect(content().string("User Not Found"));
    }
}
```