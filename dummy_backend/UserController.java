package dummy_backend;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/users")
public class UserController {

    @GetMapping("/{id}")
    public ResponseEntity<String> getUserById(@PathVariable String id) {
        if (id == null || id.isEmpty()) {
            return new ResponseEntity<>("ID cannot be empty", HttpStatus.BAD_REQUEST);
        }
        if (id.equals("999")) {
            return new ResponseEntity<>("User Not Found", HttpStatus.NOT_FOUND);
        }
        return new ResponseEntity<>("User Data for " + id, HttpStatus.OK);
    }
}